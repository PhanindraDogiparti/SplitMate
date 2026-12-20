import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  Bell,
  BellRing,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Globe,
  Loader2,
  LogOut,
  Mail,
  Phone,
  Save,
  Smartphone,
  User,
  Wallet,
} from "lucide-react";
import AppLayout from "../components/AppLayout";
import {
  getNotificationPermission,
  isPushAlertsEnabled,
  requestPushPermission,
  setPushAlertsEnabled,
  showLocalPushNotification,
  usePWA,
} from "../pwa/pwa";

const API_BASE_URL = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

type MemberRole = "ADMIN" | "MEMBER";

interface MemberProfilePayload {
  name: string;
  email: string;
  upiId?: string;
  role: MemberRole;
}

interface SessionInfo {
  sessionId: string;
  device: string;
  lastLogin: string;
  startedAt: string;
}

interface StoredProfile extends MemberProfilePayload {
  username: string;
  phone: string;
  defaultCurrency: string;
  notifyExpenses: boolean;
  notifySettlements: boolean;
  lastLogin: string;
  session: SessionInfo;
}

function getOrCreateSessionInfo(existing?: Partial<SessionInfo>): SessionInfo {
  const nowIso = new Date().toISOString();
  const userAgent =
    typeof navigator !== "undefined" ? navigator.userAgent : "Web Browser";
  const isMac = /mac/i.test(userAgent);
  const isMobile = /iphone|android|mobile/i.test(userAgent);
  const detectedDevice = isMobile
    ? "Mobile Browser"
    : isMac
      ? "macOS Web Session"
      : "Desktop Web Session";

  let sessionId = existing?.sessionId;
  if (!sessionId) {
    sessionId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? `sess_${crypto.randomUUID().slice(0, 8)}`
        : `sess_${Date.now().toString(36)}`;
  }

  const lastLogin =
    localStorage.getItem("splitmate_last_login") ||
    existing?.lastLogin ||
    nowIso;

  localStorage.setItem("splitmate_last_login", lastLogin);

  const info: SessionInfo = {
    sessionId,
    device: existing?.device || detectedDevice,
    lastLogin,
    startedAt: existing?.startedAt || nowIso,
  };

  localStorage.setItem("splitmate_session", JSON.stringify(info));
  return info;
}

function formatDateTime(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(parsed);
}

export default function ProfilePage() {
  const initialData: StoredProfile = useMemo(() => {
    const fallbackName = "Phanindra Dogiparti";
    const fallbackEmail = "phanindra@splitmate.app";

    try {
      const rawUser = localStorage.getItem("splitmate_user");
      const rawProfile = localStorage.getItem("splitmate_profile");
      const rawSession = localStorage.getItem("splitmate_session");
      const userObj = rawUser ? JSON.parse(rawUser) : {};
      const profObj = rawProfile ? JSON.parse(rawProfile) : {};
      const sessObj = rawSession ? JSON.parse(rawSession) : {};

      const resolvedName =
        profObj.name ||
        profObj.fullName ||
        userObj.name ||
        userObj.fullName ||
        fallbackName;

      const resolvedEmail =
        profObj.email || userObj.email || fallbackEmail;

      const role: MemberRole =
        profObj.role === "ADMIN" || userObj.role === "ADMIN" ? "ADMIN" : "MEMBER";

      const session = getOrCreateSessionInfo({
        ...sessObj,
        lastLogin: profObj.lastLogin || userObj.lastLogin || sessObj.lastLogin,
      });

      return {
        name: resolvedName,
        email: resolvedEmail,
        upiId: profObj.upiId ?? userObj.upiId ?? "",
        role,
        username:
          profObj.username ||
          userObj.username ||
          resolvedEmail.split("@")[0]?.replace(/[^a-zA-Z0-9._-]/g, "") ||
          "",
        phone: profObj.phone ?? userObj.phone ?? "",
        defaultCurrency: profObj.defaultCurrency || userObj.defaultCurrency || "INR",
        notifyExpenses: profObj.notifyExpenses ?? userObj.notifyExpenses ?? true,
        notifySettlements: profObj.notifySettlements ?? userObj.notifySettlements ?? true,
        lastLogin: session.lastLogin,
        session,
      };
    } catch {
      const session = getOrCreateSessionInfo();
      return {
        name: fallbackName,
        email: fallbackEmail,
        upiId: "",
        role: "MEMBER",
        username: "",
        phone: "",
        defaultCurrency: "INR",
        notifyExpenses: true,
        notifySettlements: true,
        lastLogin: session.lastLogin,
        session,
      };
    }
  }, []);

  const [name, setName] = useState(initialData.name);
  const [email, setEmail] = useState(initialData.email);
  const [upiId, setUpiId] = useState(initialData.upiId ?? "");
  const [role, setRole] = useState<MemberRole>(initialData.role);
  const [username, setUsername] = useState(initialData.username);
  const [phone, setPhone] = useState(initialData.phone);
  const [defaultCurrency, setDefaultCurrency] = useState(initialData.defaultCurrency);
  const [notifyExpenses, setNotifyExpenses] = useState(initialData.notifyExpenses);
  const [notifySettlements, setNotifySettlements] = useState(initialData.notifySettlements);
  const [sessionInfo, setSessionInfo] = useState<SessionInfo>(initialData.session);

  const [saving, setSaving] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const { canInstall, isStandalone, isIOS, promptInstall } = usePWA();
  const [pushPermission, setPushPermission] = useState(() => getNotificationPermission());
  const [pushAlertsEnabled, setPushAlertsState] = useState(() => isPushAlertsEnabled());
  const [testPushSent, setTestPushSent] = useState(false);

  async function handleTogglePushNotifications() {
    if (pushPermission !== "granted") {
      const next = await requestPushPermission();
      setPushPermission(next);
      setPushAlertsState(next === "granted");
      return;
    }
    const nextEnabled = !pushAlertsEnabled;
    setPushAlertsEnabled(nextEnabled);
    setPushAlertsState(nextEnabled);
  }

  async function handleSendTestPush() {
    if (pushPermission !== "granted") {
      const next = await requestPushPermission();
      setPushPermission(next);
      if (next !== "granted") return;
      setPushAlertsState(true);
    } else if (!pushAlertsEnabled) {
      setPushAlertsEnabled(true);
      setPushAlertsState(true);
    }
    const ok = await showLocalPushNotification({
      title: "SplitMate Push Active",
      body: "You'll receive instant alerts for new bills & settlements.",
      url: "/group",
      tag: "splitmate-test",
    });
    if (ok) {
      setTestPushSent(true);
      setTimeout(() => setTestPushSent(false), 3000);
    }
  }

  useEffect(() => {
    const current = getOrCreateSessionInfo(sessionInfo);
    setSessionInfo(current);

    const token = localStorage.getItem("splitmate_token");
    if (!token) return;

    let cancelled = false;
    fetch(`${API_BASE_URL}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (cancelled) return;
        const dbUser = payload?.data?.user;
        if (!dbUser) return;

        const nextName = String(dbUser.name || "");
        const nextEmail = String(dbUser.email || "");
        const nextUpi = String(dbUser.upiId ?? "");
        const nextRole: MemberRole = dbUser.role === "ADMIN" ? "ADMIN" : "MEMBER";
        const nextUsername = String(
          dbUser.username ||
            (nextEmail ? nextEmail.split("@")[0].replace(/[^a-zA-Z0-9._-]/g, "") : "")
        );
        const nextPhone = String(dbUser.phone ?? "");
        const nextCurrency = String(dbUser.defaultCurrency || "INR");
        const nextNotifyExpenses =
          dbUser.notifyExpenses !== undefined ? Boolean(dbUser.notifyExpenses) : true;
        const nextNotifySettlements =
          dbUser.notifySettlements !== undefined ? Boolean(dbUser.notifySettlements) : true;

        if (nextName) setName(nextName);
        if (nextEmail) setEmail(nextEmail);
        setUpiId(nextUpi);
        setRole(nextRole);
        setUsername(nextUsername);
        setPhone(nextPhone);
        setDefaultCurrency(nextCurrency);
        setNotifyExpenses(nextNotifyExpenses);
        setNotifySettlements(nextNotifySettlements);

        const nextSession = getOrCreateSessionInfo({
          ...current,
          sessionId: dbUser.sessionId || current.sessionId,
          lastLogin: dbUser.lastLogin || current.lastLogin,
        });
        setSessionInfo(nextSession);

        try {
          const rawUser = localStorage.getItem("splitmate_user");
          const parsedUser = rawUser ? JSON.parse(rawUser) : {};
          localStorage.setItem(
            "splitmate_user",
            JSON.stringify({
              ...parsedUser,
              ...dbUser,
              fullName: nextName || parsedUser.fullName,
            })
          );
          localStorage.setItem(
            "splitmate_profile",
            JSON.stringify({
              name: nextName,
              email: nextEmail,
              upiId: nextUpi,
              role: nextRole,
              username: nextUsername,
              phone: nextPhone,
              defaultCurrency: nextCurrency,
              notifyExpenses: nextNotifyExpenses,
              notifySettlements: nextNotifySettlements,
              lastLogin: nextSession.lastLogin,
              session: nextSession,
            })
          );
        } catch {
          // ignore storage errors
        }
      })
      .catch(() => {
        // fallback to localStorage if offline
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const initials = name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

  const persistProfileLocally = useCallback(
    (payload: MemberProfilePayload, activeSession: SessionInfo) => {
      const fullRecord: StoredProfile = {
        name: payload.name,
        email: payload.email,
        upiId: payload.upiId,
        role: payload.role,
        username: username.trim().toLowerCase(),
        phone: phone.trim(),
        defaultCurrency,
        notifyExpenses,
        notifySettlements,
        lastLogin: activeSession.lastLogin,
        session: activeSession,
      };

      localStorage.setItem("splitmate_profile", JSON.stringify(fullRecord));
      localStorage.setItem("splitmate_last_login", activeSession.lastLogin);
      localStorage.setItem("splitmate_session", JSON.stringify(activeSession));

      try {
        const rawUser = localStorage.getItem("splitmate_user");
        const parsedUser = rawUser ? JSON.parse(rawUser) : {};
        localStorage.setItem(
          "splitmate_user",
          JSON.stringify({
            ...parsedUser,
            name: payload.name,
            fullName: payload.name,
            email: payload.email,
            upiId: payload.upiId,
            role: payload.role,
            username: username.trim().toLowerCase(),
            phone: phone.trim(),
            defaultCurrency,
            notifyExpenses,
            notifySettlements,
            lastLogin: activeSession.lastLogin,
            sessionId: activeSession.sessionId,
          })
        );
      } catch {
        // ignore storage errors
      }
    },
    [defaultCurrency, notifyExpenses, notifySettlements, phone, username]
  );

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setErrorBanner(null);
    setSavedBanner(null);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedUpi = upiId.trim();

    if (!trimmedName || trimmedName.length > 120) {
      setErrorBanner("Name must be between 1 and 120 characters.");
      return;
    }

    if (!trimmedEmail || trimmedEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorBanner("Please enter a valid email address.");
      return;
    }

    if (trimmedUpi.length > 100) {
      setErrorBanner("UPI ID must be 100 characters or fewer.");
      return;
    }

    const memberPayload: MemberProfilePayload = {
      name: trimmedName,
      email: trimmedEmail,
      ...(trimmedUpi ? { upiId: trimmedUpi } : { upiId: "" }),
      role,
    };

    const refreshedSession: SessionInfo = {
      ...sessionInfo,
      lastLogin: localStorage.getItem("splitmate_last_login") || sessionInfo.lastLogin,
    };

    setSaving(true);
    try {
      const token = localStorage.getItem("splitmate_token");
      if (token) {
        const res = await fetch(`${API_BASE_URL}/api/v1/auth/me`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          credentials: "include",
          body: JSON.stringify({
            ...memberPayload,
            username: username.trim().toLowerCase(),
            phone: phone.trim(),
            defaultCurrency,
            notifyExpenses,
            notifySettlements,
            sessionId: refreshedSession.sessionId,
            lastLogin: refreshedSession.lastLogin,
          }),
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.message || "Failed to update profile on server.");
        }
      }

      persistProfileLocally(memberPayload, refreshedSession);
      setSessionInfo(refreshedSession);
      setSavedBanner("Profile, UPI details, and session state saved to database.");
      setTimeout(() => setSavedBanner(null), 3000);
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : "Failed to save profile to server."
      );
    } finally {
      setSaving(false);
    }
  }

  function handleCopyUpi() {
    if (!upiId.trim()) return;
    navigator.clipboard?.writeText(upiId.trim());
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 2000);
  }

  const navigate = useNavigate();

  return (
    <AppLayout
      title="Account"
      headerActions={
        <button
          type="button"
          disabled={saving}
          onClick={(e) => void handleSaveProfile(e)}
          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#0f2924] px-3.5 text-xs font-bold text-white transition hover:brightness-110 disabled:opacity-60 dark:bg-emerald-500 dark:text-zinc-950 cursor-pointer"
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          <span>{saving ? "Saving..." : "Save"}</span>
        </button>
      }
    >
      <div className="mx-auto max-w-xl space-y-4 pb-16">
        {errorBanner && (
          <div className="flex items-center gap-2 rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>{errorBanner}</span>
          </div>
        )}

        {savedBanner && (
          <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{savedBanner}</span>
          </div>
        )}

        {/* CLEAN ACCOUNT HEADER ROW */}
        <div className="flex items-center justify-between gap-3 py-1">
          <div className="flex min-w-0 items-center gap-3.5">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#0f2924] font-display text-lg font-extrabold text-white dark:bg-emerald-500 dark:text-zinc-950">
              {initials || "U"}
            </div>
            <div className="min-w-0">
              <h2 className="truncate font-display text-lg font-bold text-slate-900 dark:text-white">
                {name}
              </h2>
              <p className="truncate text-xs text-slate-500 dark:text-zinc-400">
                {email}
              </p>
              {upiId && (
                <button
                  type="button"
                  onClick={handleCopyUpi}
                  className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#e6f7f1] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#0f2924] dark:bg-emerald-950/60 dark:text-emerald-300 cursor-pointer"
                >
                  <span>{upiId}</span>
                  {copiedUpi ? (
                    <Check className="h-3 w-3 text-emerald-600" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                </button>
              )}
            </div>
          </div>
        </div>

        <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4">
          {/* PROFILE & UPI DETAILS */}
          <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center gap-3 px-4 py-3">
              <User className="h-4 w-4 shrink-0 text-slate-400" />
              <div className="min-w-0 flex-1">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Full Name
                </label>
                <input
                  required
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-transparent text-sm font-semibold text-slate-900 outline-none dark:text-white"
                />
              </div>
            </div>

            <div className="flex items-center gap-3 px-4 py-3">
              <Mail className="h-4 w-4 shrink-0 text-slate-400" />
              <div className="min-w-0 flex-1">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Email
                </label>
                <input
                  required
                  type="email"
                  maxLength={254}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-transparent text-sm font-semibold text-slate-900 outline-none dark:text-white"
                />
              </div>
            </div>

            <div className="flex items-center gap-3 px-4 py-3">
              <Wallet className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <div className="min-w-0 flex-1">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  UPI ID (for settlements)
                </label>
                <input
                  maxLength={100}
                  placeholder="yourname@okaxis"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  className="w-full bg-transparent font-mono text-sm font-semibold text-slate-900 outline-none dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 divide-x divide-slate-100 dark:divide-zinc-800">
              <div className="flex items-center gap-2.5 px-4 py-3">
                <Phone className="h-4 w-4 shrink-0 text-slate-400" />
                <div className="min-w-0 flex-1">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Phone
                  </label>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 ..."
                    className="w-full bg-transparent text-xs font-semibold text-slate-900 outline-none dark:text-white"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2.5 px-4 py-3">
                <Globe className="h-4 w-4 shrink-0 text-slate-400" />
                <div className="min-w-0 flex-1">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Currency
                  </label>
                  <select
                    value={defaultCurrency}
                    onChange={(e) => setDefaultCurrency(e.target.value)}
                    className="w-full bg-transparent text-xs font-bold text-slate-900 outline-none dark:text-white cursor-pointer"
                  >
                    <option value="INR">INR (₹)</option>
                    <option value="USD">USD ($)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="GBP">GBP (£)</option>
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* NOTIFICATIONS & PUSH */}
          <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
            <label className="flex items-center justify-between gap-3 px-4 py-3 cursor-pointer">
              <div className="flex items-center gap-3">
                <Bell className="h-4 w-4 text-slate-400" />
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    Expense Alerts
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    When bills are added, edited, or deleted
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={notifyExpenses}
                onChange={(e) => setNotifyExpenses(e.target.checked)}
                className="h-4 w-4 rounded accent-[#0f2924] dark:accent-emerald-500"
              />
            </label>

            <label className="flex items-center justify-between gap-3 px-4 py-3 cursor-pointer">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="h-4 w-4 text-slate-400" />
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    Settlement Alerts
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    When a payment is recorded
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={notifySettlements}
                onChange={(e) => setNotifySettlements(e.target.checked)}
                className="h-4 w-4 rounded accent-[#0f2924] dark:accent-emerald-500"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <div className="flex items-center gap-3">
                <BellRing className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    Device Push Notifications
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    {pushPermission === "unsupported"
                      ? "Not supported in this browser"
                      : pushPermission === "denied"
                        ? "Blocked in browser settings"
                        : pushPermission === "granted" && pushAlertsEnabled
                          ? "Active on this device"
                          : "Enable instant OS alerts"}
                  </p>
                </div>
              </div>

              {pushPermission !== "unsupported" && pushPermission !== "denied" && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleTogglePushNotifications()}
                    className={`rounded-full px-3 py-1 text-[11px] font-bold transition cursor-pointer ${
                      pushPermission === "granted" && pushAlertsEnabled
                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                        : "bg-[#0f2924] text-white dark:bg-emerald-500 dark:text-zinc-950"
                    }`}
                  >
                    {pushPermission === "granted" && pushAlertsEnabled ? "Enabled" : "Enable"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSendTestPush()}
                    className="rounded-full border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:border-zinc-700 dark:text-zinc-200 cursor-pointer"
                  >
                    {testPushSent ? "Sent!" : "Test"}
                  </button>
                </div>
              )}
            </div>

            {(canInstall || isIOS || isStandalone) && (
              <div className="flex items-center justify-between gap-2 px-4 py-3">
                <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-zinc-300">
                  <Smartphone className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                  {isStandalone ? (
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      Installed as SplitMate App
                    </span>
                  ) : isIOS ? (
                    <span className="text-[11px]">
                      Tap <strong>Share</strong> → <strong>Add to Home Screen</strong>
                    </span>
                  ) : (
                    <span className="text-xs font-semibold">Install SplitMate App</span>
                  )}
                </div>
                {canInstall && (
                  <button
                    type="button"
                    onClick={() => void promptInstall()}
                    className="inline-flex items-center gap-1 rounded-full bg-[#0f2924] px-3 py-1 text-[11px] font-bold text-white dark:bg-emerald-500 dark:text-zinc-950 cursor-pointer"
                  >
                    <Download className="h-3 w-3" />
                    Install
                  </button>
                )}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#0f2924] text-sm font-bold text-white shadow-sm transition hover:brightness-110 disabled:opacity-60 dark:bg-emerald-500 dark:text-zinc-950 cursor-pointer"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            <span>{saving ? "Saving..." : "Save changes"}</span>
          </button>

          <button
            type="button"
            onClick={() => navigate("/logout-confirmation")}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-full border border-rose-200 bg-white text-sm font-bold text-rose-600 transition hover:bg-rose-50 dark:border-rose-900/50 dark:bg-zinc-900 dark:text-rose-400 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Log out</span>
          </button>
        </form>
      </div>
    </AppLayout>
  );
}
