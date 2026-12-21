import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  ArrowLeftRight,
  ArrowUp,
  Bell,
  Check,
  Download,
  FolderKanban,
  Loader2,
  LogOut,
  Moon,
  Plus,
  Receipt,
  RefreshCw,
  Sun,
  Trash2,
  User,
  Users,
  Wallet,
  WifiOff,
  X,
} from "lucide-react";
import {
  getLastPushSeenAt,
  getNotificationPermission,
  isPushAlertsEnabled,
  requestPushPermission,
  setLastPushSeenAt,
  showLocalPushNotification,
  usePWA,
} from "../pwa/pwa";

const API_BASE_URL = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

let cachedNotifications: NotificationItem[] = [];
let lastNotificationsFetchAt = 0;

if (typeof window !== "undefined") {
  window.addEventListener("splitmate:notifications-refresh", () => {
    lastNotificationsFetchAt = 0;
  });
}

interface StoredUser {
  id?: string;
  fullName?: string;
  name?: string;
  email: string;
}

interface NotificationItem {
  id: string;
  type: "EXPENSE_CREATED" | "EXPENSE_UPDATED" | "EXPENSE_DELETED" | "SETTLEMENT";
  title: string;
  message: string;
  groupId: string;
  groupName: string;
  amount: number;
  currency: string;
  createdAt: string;
}

interface AppLayoutProps {
  title: string;
  subtitle?: string;
  headerActions?: React.ReactNode;
  hideMobileHeader?: boolean;
  children: React.ReactNode;
}

function getNotificationPreferences() {
  try {
    const profile = JSON.parse(localStorage.getItem("splitmate_profile") || "{}");
    return {
      expenses: profile.notifyExpenses !== false,
      settlements: profile.notifySettlements !== false,
    };
  } catch {
    return { expenses: true, settlements: true };
  }
}

function getAuthHeaders(): HeadersInit {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const token = localStorage.getItem("splitmate_token");
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

function formatNotificationAmount(amount: number, currency: string): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

function formatNotificationTime(value: string): string {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "";
  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60_000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(timestamp);
}

export default function AppLayout({
  title,
  headerActions,
  hideMobileHeader = false,
  children,
}: AppLayoutProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const notificationBoxRef = useRef<HTMLDivElement>(null);
  const { isOnline, canInstall, promptInstall, updateAvailable, applyUpdate } = usePWA();

  const currentUser: StoredUser = useMemo(() => {
    try {
      const raw = localStorage.getItem("splitmate_user");
      return raw
        ? JSON.parse(raw)
        : { fullName: "User", email: "user@splitmate.app" };
    } catch {
      return { fullName: "User", email: "user@splitmate.app" };
    }
  }, [location.pathname]);

  const displayName =
    currentUser.fullName ||
    currentUser.name ||
    currentUser.email?.split("@")[0] ||
    "User";

  const initials = displayName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

  const notificationReadKey = `splitmate_notifications_last_read:${currentUser.email.toLowerCase()}`;
  const [notifications, setNotifications] = useState<NotificationItem[]>(cachedNotifications);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [refreshingApp, setRefreshingApp] = useState(false);
  const [notificationsError, setNotificationsError] = useState<string | null>(null);
  const [pushPermission, setPushPermission] = useState(() => getNotificationPermission());
  const [lastReadAt, setLastReadAt] = useState(
    () => Number(localStorage.getItem(notificationReadKey)) || 0,
  );

  const unreadNotificationCount = useMemo(
    () =>
      notifications.filter(
        (notification) => new Date(notification.createdAt).getTime() > lastReadAt,
      ).length,
    [notifications, lastReadAt],
  );

  const fetchNotifications = useCallback(async (silent = false) => {
    if (!localStorage.getItem("splitmate_token")) {
      setNotifications([]);
      setNotificationsError(null);
      return;
    }

    if (!silent && cachedNotifications.length === 0) setNotificationsLoading(true);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(`${API_BASE_URL}/api/v1/notifications`, {
        headers: getAuthHeaders(),
        signal: controller.signal,
      });
      const payload = (await response.json().catch(() => ({}))) as {
        data?: NotificationItem[];
        message?: string;
      };
      if (!response.ok) {
        throw new Error(payload.message || "Unable to load notifications.");
      }

      const preferences = getNotificationPreferences();
      const list = Array.isArray(payload.data) ? payload.data : [];
      const filtered = list.filter((notification) =>
        notification.type === "SETTLEMENT"
          ? preferences.settlements
          : preferences.expenses,
      );
      cachedNotifications = filtered;
      lastNotificationsFetchAt = Date.now();
      setNotifications(filtered);

      if (filtered.length > 0) {
        const newest = filtered[0];
        const newestTime = new Date(newest.createdAt).getTime();
        const lastPushSeen = getLastPushSeenAt();
        const isRecentFirstTime = lastPushSeen === 0 && Number.isFinite(newestTime) && Date.now() - newestTime < 60_000;
        if (Number.isFinite(newestTime) && (newestTime > lastPushSeen || isRecentFirstTime) && newestTime > lastReadAt) {
          setLastPushSeenAt(newestTime);
          if (isPushAlertsEnabled()) {
            void showLocalPushNotification({
              title: `${newest.title} · ${newest.groupName}`,
              body: `${newest.message} (${formatNotificationAmount(newest.amount, newest.currency)})`,
              url: `/groups/${newest.groupId}`,
              tag: newest.id,
            });
          }
        } else if (lastPushSeen === 0 && Number.isFinite(newestTime)) {
          setLastPushSeenAt(newestTime);
        }
      }

      setNotificationsError(null);
    } catch (error) {
      if (!silent) {
        setNotificationsError(
          error instanceof Error ? error.message : "Unable to load notifications.",
        );
      }
    } finally {
      window.clearTimeout(timeoutId);
      if (!silent) setNotificationsLoading(false);
    }
  }, [lastReadAt]);

  useEffect(() => {
    const isStale = Date.now() - lastNotificationsFetchAt > 10_000;
    if (isStale || cachedNotifications.length === 0) {
      void fetchNotifications(cachedNotifications.length > 0);
    }

    const pollTimer = window.setInterval(() => {
      void fetchNotifications(true);
    }, 20_000);

    const handleRefresh = () => void fetchNotifications(true);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void fetchNotifications(true);
      }
    };
    window.addEventListener("focus", handleRefresh);
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("splitmate:notifications-refresh", handleRefresh);

    return () => {
      window.clearInterval(pollTimer);
      window.removeEventListener("focus", handleRefresh);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("splitmate:notifications-refresh", handleRefresh);
    };
  }, [fetchNotifications]);

  useEffect(() => {
    setNotificationsOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [location.pathname]);

  useEffect(() => {
    if (!notificationsOpen) return;

    const handleOutsidePress = (event: MouseEvent | TouchEvent) => {
      if (
        notificationBoxRef.current &&
        !notificationBoxRef.current.contains(event.target as Node)
      ) {
        setNotificationsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setNotificationsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsidePress);
    document.addEventListener("touchstart", handleOutsidePress, { passive: true });
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handleOutsidePress);
      document.removeEventListener("touchstart", handleOutsidePress);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [notificationsOpen]);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem("splitmate_theme");
    if (saved) return saved === "dark";
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  });
  const [showScrollTop, setShowScrollTop] = useState(false);

  useEffect(() => {
    const onScroll = () => setShowScrollTop(window.scrollY > 280);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add("dark");
      localStorage.setItem("splitmate_theme", "dark");
    } else {
      root.classList.remove("dark");
      localStorage.setItem("splitmate_theme", "light");
    }
  }, [darkMode]);

  useEffect(() => {
    setLastReadAt(Number(localStorage.getItem(notificationReadKey)) || 0);
  }, [notificationReadKey]);

  function markNotificationsRead() {
    const readAt = Date.now();
    localStorage.setItem(notificationReadKey, String(readAt));
    setLastReadAt(readAt);
  }

  function toggleNotifications() {
    const nextOpen = !notificationsOpen;
    setNotificationsOpen(nextOpen);
    if (nextOpen) {
      if (getNotificationPermission() === "default") {
        void requestPushPermission().then((perm) => setPushPermission(perm));
      }
      void fetchNotifications(notifications.length > 0);
    }
  }

  function handleLogout() {
    setNotificationsOpen(false);
    navigate("/logout-confirmation");
  }

  const navLinks = [
    { to: "/group", label: "Groups", icon: Users },
    { to: "/friends", label: "Friends", icon: User },
    { to: "/transactions", label: "Activity", icon: Activity },
    { to: "/profile", label: "Account", icon: Wallet },
  ];

  const showFloatingAddExpense =
    location.pathname === "/group" ||
    location.pathname === "/friends" ||
    location.pathname === "/transactions";

  return (
    <div
      className={`min-h-dvh w-full bg-[#f8f7f4] text-[#0f2924] lg:pb-0 dark:bg-zinc-950 dark:text-zinc-100 ${
        showFloatingAddExpense
          ? "pb-[calc(9.5rem+env(safe-area-inset-bottom))]"
          : "pb-[calc(5.75rem+env(safe-area-inset-bottom))]"
      }`}
    >
      <div className="flex min-h-dvh w-full">
        {/* DESKTOP SIDEBAR */}
        <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col justify-between border-r border-slate-200/80 bg-white p-4 lg:flex dark:border-zinc-800 dark:bg-zinc-950">
          <div>
            <Link to="/group" className="flex items-center gap-2.5 px-1.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0f2924] text-white dark:bg-emerald-500 dark:text-zinc-950">
                <Wallet className="h-5 w-5" />
              </div>
              <span className="font-display text-lg font-extrabold tracking-tight text-[#0f2924] dark:text-white">
                Split<span className="text-emerald-600 dark:text-emerald-400">Mate</span>
              </span>
            </Link>

            <Link
              to="/expenses"
              className="mt-5 flex h-10 w-full items-center justify-center gap-2 rounded-full bg-[#0f2924] px-4 text-sm font-semibold text-white shadow-sm transition hover:brightness-110 dark:bg-emerald-500 dark:text-zinc-950"
            >
              <Plus className="h-4 w-4" />
              Add expense
            </Link>

            <nav className="mt-5 space-y-1">
              {navLinks.map((item) => {
                const Icon = item.icon;
                const isActive =
                  item.to === "/group"
                    ? location.pathname === "/group" ||
                      location.pathname.startsWith("/groups/")
                    : location.pathname === item.to;

                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${
                      isActive
                        ? "bg-[#e6f7f1] font-semibold text-[#0f2924] dark:bg-emerald-950/60 dark:text-emerald-300"
                        : "font-medium text-slate-600 hover:bg-slate-100 dark:text-zinc-400 dark:hover:bg-zinc-900"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>

            {canInstall && (
              <button
                type="button"
                onClick={() => void promptInstall()}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-[#e6f7f1] px-3 py-2 text-xs font-bold text-[#0f2924] transition hover:brightness-95 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Install App
              </button>
            )}
          </div>

          <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-zinc-800">
            <Link
              to="/profile"
              className="flex items-center gap-2.5 rounded-xl p-2 transition hover:bg-slate-50 dark:hover:bg-zinc-900"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0f2924] text-xs font-bold text-white dark:bg-emerald-500 dark:text-zinc-950">
                {initials || "U"}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                  {displayName}
                </p>
                <p className="truncate text-[11px] text-slate-500 dark:text-zinc-400">
                  {currentUser.email}
                </p>
              </div>
            </Link>

            <button
              type="button"
              onClick={handleLogout}
              className="flex h-9 w-full items-center justify-center gap-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 transition hover:bg-rose-50 hover:text-rose-600 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Logout
            </button>
          </div>
        </aside>

        {/* MAIN CONTENT AREA */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* CLEAN EDITORIAL MOBILE-APP TOP BAR */}
          <header
            className={`sticky top-0 z-30 bg-[#f8f7f4]/95 text-[#0f2924] backdrop-blur-md lg:border-b lg:border-slate-200/70 lg:bg-white/95 dark:bg-zinc-950/95 dark:text-white lg:dark:border-zinc-800/80 ${
              hideMobileHeader ? "hidden lg:block" : ""
            }`}
          >
            <div className="mx-auto flex h-13 w-full max-w-7xl items-center justify-between gap-2 px-3.5 sm:px-6">
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex h-7.5 w-7.5 shrink-0 items-center justify-center rounded-xl bg-[#0f2924] text-white lg:hidden dark:bg-emerald-500/20 dark:text-emerald-300">
                  <FolderKanban className="h-3.5 w-3.5" />
                </span>
                <h1 className="truncate font-display text-lg font-extrabold tracking-tight text-[#0f2924] dark:text-white">
                  {title}
                </h1>
                {!isOnline && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                    <WifiOff className="h-3 w-3" />
                    Offline
                  </span>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1">
                {headerActions}

                {canInstall && (
                  <button
                    type="button"
                    onClick={() => void promptInstall()}
                    title="Install SplitMate"
                    className="flex h-8.5 w-8.5 items-center justify-center rounded-full border border-slate-200/80 bg-white text-[#0f2924] shadow-2xs transition hover:bg-slate-100 lg:hidden dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 cursor-pointer"
                  >
                    <Download className="h-4 w-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (refreshingApp) return;
                    setRefreshingApp(true);
                    window.dispatchEvent(new Event("splitmate:expenses-updated"));
                    window.dispatchEvent(new Event("splitmate:notifications-refresh"));
                    void fetchNotifications(true).finally(() => {
                      window.setTimeout(() => setRefreshingApp(false), 450);
                    });
                  }}
                  aria-label="Refresh app data"
                  title="Refresh"
                  className="flex h-8.5 w-8.5 items-center justify-center rounded-full border border-slate-200/80 bg-white text-[#0f2924] shadow-2xs transition hover:bg-slate-100 lg:h-9 lg:w-9 lg:border-0 lg:bg-transparent lg:shadow-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 lg:dark:bg-transparent lg:dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <RefreshCw className={`h-4 w-4 lg:h-4.5 lg:w-4.5 ${refreshingApp ? "animate-spin" : ""}`} />
                </button>

                <button
                  type="button"
                  onClick={() => setDarkMode(!darkMode)}
                  aria-label="Toggle theme"
                  className="flex h-8.5 w-8.5 items-center justify-center rounded-full border border-slate-200/80 bg-white text-[#0f2924] shadow-2xs transition hover:bg-slate-100 lg:h-9 lg:w-9 lg:border-0 lg:bg-transparent lg:shadow-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 lg:dark:bg-transparent lg:dark:hover:bg-zinc-800 cursor-pointer"
                >
                  {darkMode ? (
                    <Sun className="h-4 w-4 text-amber-400 lg:h-4.5 lg:w-4.5" />
                  ) : (
                    <Moon className="h-4 w-4 lg:h-4.5 lg:w-4.5" />
                  )}
                </button>

                <div ref={notificationBoxRef} className="relative">
                  <button
                    type="button"
                    onClick={toggleNotifications}
                    aria-label="Notifications"
                    className="relative flex h-8.5 w-8.5 items-center justify-center rounded-full border border-slate-200/80 bg-white text-[#0f2924] shadow-2xs transition hover:bg-slate-100 lg:h-9 lg:w-9 lg:border-0 lg:bg-transparent lg:shadow-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 lg:dark:bg-transparent lg:dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <Bell className="h-4 w-4 lg:h-4.5 lg:w-4.5" />
                    {unreadNotificationCount > 0 && (
                      <span className="absolute top-1.5 right-1.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-zinc-900" />
                    )}
                  </button>

                  {notificationsOpen && (
                    <>
                      <div
                        onClick={() => setNotificationsOpen(false)}
                        className="fixed inset-0 z-40 hidden bg-black/20 sm:block lg:hidden"
                      />
                      <section
                        role="dialog"
                        aria-label="Notifications"
                        className="fixed inset-0 z-50 flex h-dvh w-full flex-col overflow-hidden bg-white sm:inset-auto sm:absolute sm:top-full sm:right-0 sm:mt-1 sm:h-auto sm:max-h-[70dvh] sm:w-88 sm:rounded-2xl sm:border sm:border-slate-200 sm:shadow-xl dark:bg-zinc-950 sm:dark:border-zinc-800 sm:dark:bg-zinc-900"
                      >
                        <header className="flex items-center justify-between border-b border-slate-100 px-3.5 py-2.5 dark:border-zinc-800">
                          <span className="text-sm font-bold text-slate-900 dark:text-white">
                            Notifications
                          </span>
                          <div className="flex items-center gap-1">
                            {unreadNotificationCount > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  markNotificationsRead();
                                  setNotificationsOpen(false);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-[#0f2924] hover:bg-[#e6f7f1] dark:text-emerald-400 cursor-pointer"
                              >
                                <Check className="h-3.5 w-3.5" />
                                Mark read
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setNotificationsOpen(false)}
                              className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        </header>

                        <div className="overflow-y-auto">
                          {pushPermission === "default" && (
                            <div className="flex items-center justify-between gap-2 border-b border-emerald-100 bg-[#e6f7f1] px-3.5 py-2.5 dark:border-emerald-900/40 dark:bg-emerald-950/30">
                              <span className="text-[11px] font-semibold text-[#0f2924] dark:text-emerald-200">
                                Get alerts in your mobile status bar
                              </span>
                              <button
                                type="button"
                                onClick={() => void requestPushPermission().then((perm) => setPushPermission(perm))}
                                className="shrink-0 rounded-full bg-[#0f2924] px-3 py-1 text-[11px] font-bold text-white hover:brightness-110 dark:bg-emerald-500 dark:text-zinc-950 cursor-pointer"
                              >
                                Enable
                              </button>
                            </div>
                          )}
                          {notificationsLoading && notifications.length === 0 ? (
                            <div className="flex items-center justify-center gap-2 p-6 text-xs text-slate-500">
                              <Loader2 className="h-4 w-4 animate-spin" />
                              Loading...
                            </div>
                          ) : notificationsError ? (
                            <div className="p-4 text-xs text-rose-600">
                              {notificationsError}
                            </div>
                          ) : notifications.length === 0 ? (
                            <p className="p-6 text-center text-xs text-slate-500">
                              No notifications yet.
                            </p>
                          ) : (
                            notifications.map((notification) => {
                              const Icon =
                                notification.type === "SETTLEMENT"
                                  ? ArrowLeftRight
                                  : notification.type === "EXPENSE_DELETED"
                                    ? Trash2
                                    : Receipt;
                              const isDeleted = notification.type === "EXPENSE_DELETED";
                              const isUnread =
                                new Date(notification.createdAt).getTime() > lastReadAt;
                              return (
                                <Link
                                  key={notification.id}
                                  to={`/groups/${notification.groupId}`}
                                  onClick={() => {
                                    markNotificationsRead();
                                    setNotificationsOpen(false);
                                  }}
                                  className={`flex gap-3 border-b border-slate-100 p-3 transition hover:bg-slate-50 dark:border-zinc-800 dark:hover:bg-zinc-800/60 ${
                                    isUnread ? "bg-[#e6f7f1]/60 dark:bg-emerald-950/25" : ""
                                  }`}
                                >
                                  <span
                                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                                      isDeleted
                                        ? "bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400"
                                        : "bg-[#e6f7f1] text-[#0f2924] dark:bg-emerald-950/60 dark:text-emerald-300"
                                    }`}
                                  >
                                    <Icon className="h-4 w-4" />
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span className="flex items-center justify-between gap-2">
                                      <span className="text-xs font-bold text-slate-900 dark:text-zinc-100">
                                        {notification.title}
                                      </span>
                                      <span className="text-[10px] text-slate-400">
                                        {formatNotificationTime(notification.createdAt)}
                                      </span>
                                    </span>
                                    <span className="block truncate text-xs text-slate-600 dark:text-zinc-300">
                                      {notification.message} · {notification.groupName}
                                    </span>
                                    <span className="text-[11px] font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                                      {formatNotificationAmount(
                                        notification.amount,
                                        notification.currency,
                                      )}
                                    </span>
                                  </span>
                                </Link>
                              );
                            })
                          )}
                        </div>
                      </section>
                    </>
                  )}
                </div>
              </div>
            </div>
          </header>

          {(!isOnline || updateAvailable) && (
            <div className="mx-auto w-full max-w-7xl px-3 pt-2 sm:px-6">
              {!isOnline && (
                <div className="flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                  <WifiOff className="h-3.5 w-3.5 shrink-0" />
                  Offline mode — showing cached data.
                </div>
              )}
              {updateAvailable && (
                <div className="mt-1.5 flex items-center justify-between rounded-xl bg-[#e6f7f1] px-3 py-2 text-xs font-medium text-[#0f2924] dark:bg-emerald-950/50 dark:text-emerald-200">
                  <span className="flex items-center gap-2">
                    <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                    Update ready
                  </span>
                  <button
                    type="button"
                    onClick={applyUpdate}
                    className="rounded-lg bg-[#0f2924] px-2.5 py-1 text-[11px] font-bold text-white dark:bg-emerald-500 dark:text-zinc-950 cursor-pointer"
                  >
                    Refresh
                  </button>
                </div>
              )}
            </div>
          )}

          <main
            key={location.pathname}
            className="animate-page-enter mx-auto w-full min-w-0 max-w-7xl flex-1 px-3 py-3 sm:px-6 sm:py-4"
          >
            {children}
          </main>
        </div>
      </div>

      {/* SCROLL TO TOP PILL (MOBILE) */}
      {showScrollTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          aria-label="Scroll to top"
          className="animate-pop-in fixed left-4 bottom-[calc(4.6rem+env(safe-area-inset-bottom))] z-30 flex h-10 w-10 items-center justify-center rounded-full border border-slate-200/80 bg-white/90 text-slate-700 shadow-lg backdrop-blur-md transition active:scale-90 lg:hidden dark:border-zinc-700 dark:bg-zinc-900/90 dark:text-zinc-200 cursor-pointer"
        >
          <ArrowUp className="h-4 w-4" />
        </button>
      )}

      {/* FLOATING "Add expense" PILL BUTTON (MOBILE) */}
      {showFloatingAddExpense && (
        <Link
          to="/expenses"
          className="animate-pop-in fixed right-4 bottom-[calc(5.2rem+env(safe-area-inset-bottom))] z-30 inline-flex items-center gap-2 rounded-full bg-[#0f2924] px-4 py-3 text-sm font-bold text-white shadow-lg shadow-[#0f2924]/25 transition hover:brightness-110 active:scale-95 lg:hidden dark:bg-emerald-500 dark:text-zinc-950"
        >
          <Plus className="h-4 w-4" />
          <span>Add expense</span>
        </Link>
      )}

      {/* FLOATING PILL 4-TAB MOBILE BOTTOM NAVIGATION (MATCHING REFERENCE) */}
      <nav className="fixed right-3 left-3 bottom-[max(0.65rem,env(safe-area-inset-bottom))] z-40 flex h-15 items-center justify-around rounded-full border border-slate-200/80 bg-white/95 px-2 shadow-xl shadow-slate-900/5 backdrop-blur-lg lg:hidden dark:border-zinc-800 dark:bg-zinc-900/95">
        <NavLink
          to="/group"
          replace
          className={({ isActive }) =>
            `flex flex-col items-center gap-0.5 rounded-full px-3.5 py-1.5 text-[11px] font-bold transition active:scale-90 ${
              isActive
                ? "bg-[#e6f7f1] text-[#0f2924] dark:bg-emerald-950/60 dark:text-emerald-300"
                : "text-slate-500 dark:text-zinc-400"
            }`
          }
        >
          {() => (
            <>
              <Users className="h-4.5 w-4.5" />
              <span>Groups</span>
            </>
          )}
        </NavLink>

        <NavLink
          to="/friends"
          replace
          className={({ isActive }) =>
            `flex flex-col items-center gap-0.5 rounded-full px-3.5 py-1.5 text-[11px] font-bold transition active:scale-90 ${
              isActive
                ? "bg-[#e6f7f1] text-[#0f2924] dark:bg-emerald-950/60 dark:text-emerald-300"
                : "text-slate-500 dark:text-zinc-400"
            }`
          }
        >
          {() => (
            <>
              <User className="h-4.5 w-4.5" />
              <span>Friends</span>
            </>
          )}
        </NavLink>

        <NavLink
          to="/transactions"
          replace
          className={({ isActive }) =>
            `relative flex flex-col items-center gap-0.5 rounded-full px-3.5 py-1.5 text-[11px] font-bold transition active:scale-90 ${
              isActive
                ? "bg-[#e6f7f1] text-[#0f2924] dark:bg-emerald-950/60 dark:text-emerald-300"
                : "text-slate-500 dark:text-zinc-400"
            }`
          }
        >
          {() => (
            <>
              <span className="relative">
                <Activity className="h-4.5 w-4.5" />
                {unreadNotificationCount > 0 && (
                  <span className="absolute -top-0.5 -right-1 h-2 w-2 rounded-full bg-emerald-500" />
                )}
              </span>
              <span>Activity</span>
            </>
          )}
        </NavLink>

        <NavLink
          to="/profile"
          replace
          className={({ isActive }) =>
            `flex flex-col items-center gap-0.5 rounded-full px-3.5 py-1.5 text-[11px] font-bold transition active:scale-90 ${
              isActive
                ? "bg-[#e6f7f1] text-[#0f2924] dark:bg-emerald-950/60 dark:text-emerald-300"
                : "text-slate-500 dark:text-zinc-400"
            }`
          }
        >
          {() => (
            <>
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#0f2924] text-[10px] font-bold text-white dark:bg-emerald-500 dark:text-zinc-950">
                {initials ? initials[0] : "A"}
              </span>
              <span>Account</span>
            </>
          )}
        </NavLink>
      </nav>
    </div>
  );
}
