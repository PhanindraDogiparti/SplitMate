import React, { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpDown,
  ArrowUpRight,
  BarChart3,
  Check,
  Filter,
  FolderKanban,
  Home,
  ListChecks,
  Loader2,
  Pencil,
  Plane,
  Plus,
  RotateCcw,
  Scale,
  Search,
  Share2,
  SlidersHorizontal,
  Tag,
  UserPlus,
  Users,
  Wallet,
  X,
} from "lucide-react";
import AppLayout from "../components/AppLayout";
import ShareModal from "../components/ShareModal";

const OverviewChartsPanel = lazy(() => import("../components/OverviewChartsPanel"));

const API_BASE_URL = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

type GroupType = "TRIP" | "ROOMMATE" | "FRIENDS" | "CUSTOM";
type BalanceFilter = "ALL" | "TO_RECEIVE" | "TO_GIVE" | "SETTLED";
type SortOption = "DEFAULT" | "MY_SPEND_DESC" | "GROUP_SPEND_DESC" | "BALANCE_DESC";

interface GroupMemberItem {
  id: string;
  name: string;
  email: string;
  isCurrentUser: boolean;
  role: "ADMIN" | "MEMBER";
  netBalance: number;
}

interface GroupItem {
  id: string;
  name: string;
  description: string;
  type: GroupType;
  customTypeLabel?: string;
  currency: string;
  budget?: number;
  simplifyDebts: boolean;
  totalSpend: number;
  myTotalShare: number;
  members: GroupMemberItem[];
}

interface GroupFormState {
  name: string;
  description: string;
  type: GroupType;
  customTypeLabel: string;
  currency: string;
  budget: string;
  simplifyDebts: boolean;
  inviteEmails: string;
}

const DEFAULT_FORM_STATE: GroupFormState = {
  name: "",
  description: "",
  type: "TRIP",
  customTypeLabel: "",
  currency: "INR",
  budget: "",
  simplifyDebts: true,
  inviteEmails: "",
};

const TYPE_LABELS: Record<GroupType, string> = {
  TRIP: "Trip",
  ROOMMATE: "Roommate",
  FRIENDS: "Friends",
  CUSTOM: "Custom",
};

const formatCurrency = (value: number, currency = "INR") =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);

function getAuthHeaders(): HeadersInit {
  const token = localStorage.getItem("splitmate_token");
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function getCurrentUserEmail(): string {
  try {
    const user = JSON.parse(localStorage.getItem("splitmate_user") || "{}");
    return typeof user.email === "string" ? user.email.trim().toLowerCase() : "";
  } catch {
    return "";
  }
}

function normalizeGroupFromApi(raw: Record<string, unknown>): GroupItem {
  const currentUserEmail = getCurrentUserEmail();
  const rawMembers = Array.isArray(raw.members) ? raw.members : [];

  const members: GroupMemberItem[] = rawMembers.map((m, idx) => {
    const obj = (m && typeof m === "object" ? m : {}) as Record<string, unknown>;
    const nested = (obj.user && typeof obj.user === "object" ? obj.user : {}) as Record<string, unknown>;
    const rawId = String(obj.userId ?? obj.id ?? obj._id ?? `m_${idx}`);
    const email = String(obj.email ?? nested.email ?? "");
    const isCurrentUser =
      obj.isCurrentUser === true ||
      rawId === "you" ||
      rawId === "current_user" ||
      (Boolean(currentUserEmail) && email.trim().toLowerCase() === currentUserEmail);

    return {
      id: rawId,
      name: String(obj.name ?? obj.fullName ?? nested.name ?? nested.fullName ?? (isCurrentUser ? "You" : `Member ${idx + 1}`)),
      email,
      isCurrentUser,
      role: String(obj.role || "MEMBER").toUpperCase() === "ADMIN" ? "ADMIN" : "MEMBER",
      netBalance: Number(obj.netBalance ?? obj.balance ?? 0) || 0,
    };
  });

  const rawExpenses = Array.isArray(raw.expenses)
    ? raw.expenses
    : Array.isArray(raw.recentExpenses)
      ? raw.recentExpenses
      : [];

  const computedSpend = rawExpenses.reduce((sum, e) => {
    const exp = (e && typeof e === "object" ? e : {}) as Record<string, unknown>;
    return sum + (Number(exp.amount ?? exp.totalAmount ?? 0) || 0);
  }, 0);

  const computedMyShare = rawExpenses.reduce((sum, e) => {
    const exp = (e && typeof e === "object" ? e : {}) as Record<string, unknown>;
    const amt = Number(exp.amount ?? exp.totalAmount ?? 0) || 0;
    const share = exp.yourShare !== undefined ? Number(exp.yourShare) || 0 : amt / Math.max(1, members.length);
    return sum + share;
  }, 0);

  const upperType = String(raw.type || "FRIENDS").toUpperCase();
  const type: GroupType = ["TRIP", "ROOMMATE", "FRIENDS", "CUSTOM"].includes(upperType)
    ? (upperType as GroupType)
    : "CUSTOM";

  return {
    id: String(raw.id ?? raw._id ?? `grp_${Date.now()}`),
    name: String(raw.name ?? "Untitled Group"),
    description: String(raw.description ?? "Shared group expenses"),
    type,
    customTypeLabel: raw.customTypeLabel ? String(raw.customTypeLabel) : undefined,
    currency: String(raw.currency ?? "INR"),
    budget: Number(raw.budget) > 0 ? Number(raw.budget) : undefined,
    simplifyDebts: raw.simplifyDebts !== false,
    totalSpend: raw.totalSpend !== undefined ? Number(raw.totalSpend) || 0 : computedSpend,
    myTotalShare:
      raw.myTotalShare !== undefined
        ? Number(raw.myTotalShare) || 0
        : Math.round(computedMyShare * 100) / 100,
    members: members.length > 0
      ? members
      : [{ id: "you", name: "You", email: "", isCurrentUser: true, role: "ADMIN", netBalance: 0 }],
  };
}

function computeGroupTransfers(group: GroupItem) {
  const debtors = group.members
    .filter((m) => m.netBalance < 0)
    .map((m) => ({ id: m.id, name: m.name, amount: Math.abs(m.netBalance) }))
    .sort((a, b) => b.amount - a.amount);

  const creditors = group.members
    .filter((m) => m.netBalance > 0)
    .map((m) => ({ id: m.id, name: m.name, amount: m.netBalance }))
    .sort((a, b) => b.amount - a.amount);

  const transfers: Array<{ fromId: string; from: string; toId: string; to: string; amount: number }> = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const pay = Math.min(debtors[i].amount, creditors[j].amount);
    if (pay > 0.009) {
      transfers.push({
        fromId: debtors[i].id,
        from: debtors[i].name,
        toId: creditors[j].id,
        to: creditors[j].name,
        amount: Math.round(pay * 100) / 100,
      });
    }
    debtors[i].amount -= pay;
    creditors[j].amount -= pay;
    if (debtors[i].amount < 0.01) i++;
    if (creditors[j].amount < 0.01) j++;
  }

  return transfers;
}

const GROUPS_CACHE_KEY = "splitmate_groups_cache_v1";

export default function GroupsPage() {
  const navigate = useNavigate();

  const [groups, setGroups] = useState<GroupItem[]>(() => {
    try {
      const raw = localStorage.getItem(GROUPS_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore cache parse errors
    }
    return [];
  });
  const [loading, setLoading] = useState(() => groups.length === 0);
  const [error, setError] = useState<string | null>(null);

  // Filter & Sort States
  const [filters, setFilters] = useState<{
    type: "ALL" | GroupType;
    balance: BalanceFilter;
    sort: SortOption;
  }>({ type: "ALL", balance: "ALL", sort: "DEFAULT" });
  const [draftFilters, setDraftFilters] = useState(filters);
  const [filterModalOpen, setFilterModalOpen] = useState(false);

  // Unified Create / Edit Group Modal State
  const [modalMode, setModalMode] = useState<"CREATE" | "EDIT" | null>(null);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [formState, setFormState] = useState<GroupFormState>(DEFAULT_FORM_STATE);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Share Modal State
  const [shareState, setShareState] = useState<{
    open: boolean;
    groupId: string;
    token?: string;
    loadingId: string | null;
  }>({ open: false, groupId: "", loadingId: null });

  const fetchGroups = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/groups`, { headers: getAuthHeaders() });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.message || "Failed to load groups.");
      const list = Array.isArray(payload.data) ? payload.data : Array.isArray(payload) ? payload : [];
      const normalized = list.map((item: Record<string, unknown>) => normalizeGroupFromApi(item));
      setGroups(normalized);
      try {
        localStorage.setItem(GROUPS_CACHE_KEY, JSON.stringify(normalized));
      } catch {
        // ignore storage quota errors
      }
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : `Could not connect to backend.`);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchGroups(groups.length > 0);

    const handleSilentRefresh = () => void fetchGroups(true);
    window.addEventListener("splitmate:expenses-updated", handleSilentRefresh);
    window.addEventListener("splitmate:notifications-refresh", handleSilentRefresh);
    return () => {
      window.removeEventListener("splitmate:expenses-updated", handleSilentRefresh);
      window.removeEventListener("splitmate:notifications-refresh", handleSilentRefresh);
    };
  }, [fetchGroups]);

  const activeFilterCount =
    Number(filters.type !== "ALL") +
    Number(filters.balance !== "ALL") +
    Number(filters.sort !== "DEFAULT");

  const summary = useMemo(() => {
    let toReceive = 0;
    let toGive = 0;
    let personalSpend = 0;

    groups.forEach((g) => {
      const bal = g.members.find((m) => m.isCurrentUser)?.netBalance ?? 0;
      if (bal > 0) toReceive += bal;
      if (bal < 0) toGive += Math.abs(bal);
      personalSpend += g.myTotalShare;
    });

    return {
      toReceive,
      toGive,
      netBalance: toReceive - toGive,
      personalSpend: Math.round(personalSpend * 100) / 100,
    };
  }, [groups]);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [showCharts, setShowCharts] = useState(false);

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = groups.filter((g) => {
      if (q && !g.name.toLowerCase().includes(q) && !g.description.toLowerCase().includes(q)) {
        return false;
      }
      if (filters.type !== "ALL" && g.type !== filters.type) return false;
      const myBal = g.members.find((m) => m.isCurrentUser)?.netBalance ?? 0;
      if (filters.balance === "TO_RECEIVE") return myBal > 0.01;
      if (filters.balance === "TO_GIVE") return myBal < -0.01;
      if (filters.balance === "SETTLED") return Math.abs(myBal) <= 0.01;
      return true;
    });

    if (filters.sort === "DEFAULT") return filtered;

    return [...filtered].sort((a, b) => {
      if (filters.sort === "MY_SPEND_DESC") return b.myTotalShare - a.myTotalShare;
      if (filters.sort === "GROUP_SPEND_DESC") return b.totalSpend - a.totalSpend;
      const balA = Math.abs(a.members.find((m) => m.isCurrentUser)?.netBalance ?? 0);
      const balB = Math.abs(b.members.find((m) => m.isCurrentUser)?.netBalance ?? 0);
      return balB - balA;
    });
  }, [groups, filters, searchQuery]);

  function openCreateModal() {
    setModalMode("CREATE");
    setEditingGroupId(null);
    setFormState(DEFAULT_FORM_STATE);
    setFormError(null);
  }

  function openEditModal(group: GroupItem) {
    setModalMode("EDIT");
    setEditingGroupId(group.id);
    setFormState({
      name: group.name,
      description: group.description,
      type: group.type,
      customTypeLabel: group.customTypeLabel || "",
      currency: group.currency,
      budget: group.budget ? String(group.budget) : "",
      simplifyDebts: group.simplifyDebts,
      inviteEmails: "",
    });
    setFormError(null);
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!formState.name.trim() || formSubmitting) return;
    if (formState.type === "CUSTOM" && !formState.customTypeLabel.trim()) {
      setFormError("Custom group type label is required.");
      return;
    }

    setFormSubmitting(true);
    setFormError(null);

    try {
      const isEdit = modalMode === "EDIT" && editingGroupId;
      const url = isEdit
        ? `${API_BASE_URL}/api/v1/groups/${encodeURIComponent(editingGroupId)}`
        : `${API_BASE_URL}/api/v1/groups`;

      const body: Record<string, unknown> = {
        name: formState.name.trim(),
        description: formState.description.trim() || "Shared group expenses",
        type: formState.type,
        ...(formState.type === "CUSTOM" ? { customTypeLabel: formState.customTypeLabel.trim() } : {}),
        currency: formState.currency,
        ...(formState.budget.trim() && Number(formState.budget) > 0
          ? { budget: Number(formState.budget) }
          : {}),
        simplifyDebts: formState.simplifyDebts,
      };

      if (!isEdit) {
        const emails = [...new Set(formState.inviteEmails.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean))];
        body.members = emails.map((email) => ({ name: email.split("@")[0], email, role: "MEMBER" }));
      }

      const res = await fetch(url, {
        method: isEdit ? "PATCH" : "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify(body),
      });

      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.message || `Failed to ${isEdit ? "update" : "create"} group.`);

      const rawGroup = (payload.data && typeof payload.data === "object" ? payload.data : payload) as Record<string, unknown>;
      const normalized = normalizeGroupFromApi(rawGroup);

      if (isEdit) {
        setGroups((prev) => prev.map((g) => (g.id === editingGroupId ? normalized : g)));
        setModalMode(null);
      } else {
        setGroups((prev) => [normalized, ...prev]);
        setModalMode(null);
        navigate(`/groups/${normalized.id}`);
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Operation failed.");
    } finally {
      setFormSubmitting(false);
    }
  }

  async function handleGenerateShareToken(groupId: string) {
    setShareState((prev) => ({ ...prev, loadingId: groupId }));
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/groups/${encodeURIComponent(groupId)}/share-token`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({ ttlHours: 24 }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.message || "Failed to generate share link.");
      setShareState({ open: true, groupId, token: payload.data.token, loadingId: null });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate share link.");
      setShareState((prev) => ({ ...prev, loadingId: null }));
    }
  }

  const TILE_COLORS = [
    "bg-[#e6f7f1] text-[#0f2924] dark:bg-emerald-950/60 dark:text-emerald-300",
    "bg-[#ede9fe] text-purple-900 dark:bg-purple-950/50 dark:text-purple-300",
    "bg-[#ffedd5] text-orange-900 dark:bg-orange-950/50 dark:text-orange-300",
    "bg-[#d9f3ea] text-emerald-900 dark:bg-teal-950/60 dark:text-teal-300",
    "bg-slate-100 text-[#0f2924] dark:bg-zinc-800 dark:text-zinc-200",
  ];

  return (
    <AppLayout
      title="Groups"
      headerActions={
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setSearchOpen((prev) => !prev);
              if (searchOpen) setSearchQuery("");
            }}
            aria-label="Search groups"
            className="flex h-8.5 w-8.5 items-center justify-center rounded-full border border-slate-200/80 bg-white text-[#0f2924] shadow-2xs transition hover:bg-slate-100 lg:h-9 lg:w-9 lg:border-0 lg:bg-transparent lg:shadow-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 lg:dark:bg-transparent lg:dark:hover:bg-zinc-800 cursor-pointer"
          >
            {searchOpen ? <X className="h-4 w-4 lg:h-4.5 lg:w-4.5" /> : <Search className="h-4 w-4 lg:h-4.5 lg:w-4.5" />}
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            aria-label="Create group"
            className="flex h-8.5 w-8.5 items-center justify-center rounded-full border border-slate-200/80 bg-white text-[#0f2924] shadow-2xs transition hover:bg-slate-100 lg:h-9 lg:w-9 lg:border-0 lg:bg-transparent lg:shadow-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 lg:dark:bg-transparent lg:dark:hover:bg-zinc-800 cursor-pointer"
          >
            <UserPlus className="h-4 w-4 lg:h-4.5 lg:w-4.5" />
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        {error && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => void fetchGroups(false)}
              className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {searchOpen && (
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search groups..."
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pr-9 pl-10 text-sm outline-none focus:border-purple-600 focus:bg-white dark:border-zinc-800 dark:bg-zinc-900 dark:focus:border-purple-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute top-1/2 right-3 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        )}

        {/* OVERALL BALANCE HEADLINE + FILTER ICON */}
        <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                summary.netBalance < -0.01
                  ? "bg-orange-100 text-orange-600 dark:bg-orange-950/50 dark:text-orange-400"
                  : summary.netBalance > 0.01
                    ? "bg-[#e6f7f1] text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400"
                    : "bg-[#e6f7f1] text-[#0f2924] dark:bg-emerald-950/60 dark:text-emerald-400"
              }`}
            >
              <Check className="h-4.5 w-4.5 stroke-[2.5]" />
            </span>
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-bold text-slate-900 sm:text-base dark:text-zinc-100">
                {summary.netBalance < -0.01 ? (
                  <>
                    Overall, you need to give{" "}
                    <span className="tabular-nums text-orange-600 dark:text-orange-400">
                      {formatCurrency(Math.abs(summary.netBalance))}
                    </span>
                  </>
                ) : summary.netBalance > 0.01 ? (
                  <>
                    Overall, you will receive{" "}
                    <span className="tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(summary.netBalance)}
                    </span>
                  </>
                ) : (
                  <span>Overall, all settled up</span>
                )}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                {Math.abs(summary.netBalance) <= 0.01 ? "No pending dues" : `${groups.length} active groups`}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => setShowCharts((prev) => !prev)}
              className={`inline-flex h-8 items-center gap-1 rounded-full border px-3 text-xs font-bold transition cursor-pointer ${
                showCharts
                  ? "border-[#0f2924] bg-[#0f2924] text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-zinc-950"
                  : "border-emerald-200 bg-[#e6f7f1] text-[#0f2924] hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              <span>{showCharts ? "List" : "Charts"}</span>
            </button>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={() => setFilters({ type: "ALL", balance: "ALL", sort: "DEFAULT" })}
                title="Reset filters"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-zinc-400 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setDraftFilters(filters);
                setFilterModalOpen(true);
              }}
              aria-label="Filter and sort groups"
              className={`relative flex h-9 w-9 items-center justify-center rounded-xl transition cursor-pointer ${
                activeFilterCount > 0
                  ? "bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300"
                  : "text-slate-600 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
              }`}
            >
              <SlidersHorizontal className="h-4.5 w-4.5" />
              {activeFilterCount > 0 && (
                <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-purple-600" />
              )}
            </button>
          </div>
        </div>

        {/* CHARTS & GROUP-WISE TOTALS VIEW */}
        {showCharts ? (
          <Suspense
            fallback={
              <div className="flex items-center justify-center py-12 text-xs text-slate-500">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-purple-700" />
                Loading charts...
              </div>
            }
          >
            <OverviewChartsPanel
              groups={groups}
              toReceiveYet={summary.toReceive}
              toPayYet={summary.toGive}
              formatCurrency={formatCurrency}
            />
          </Suspense>
        ) : loading ? (
          <div className="space-y-4 py-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="flex items-center gap-3.5 animate-pulse">
                <div className="h-17 w-17 shrink-0 rounded-2xl bg-slate-200 dark:bg-zinc-800" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-36 rounded bg-slate-200 dark:bg-zinc-800" />
                  <div className="h-3.5 w-28 rounded bg-slate-100 dark:bg-zinc-900" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredGroups.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 py-10 text-center dark:border-zinc-800">
            <FolderKanban className="mx-auto h-9 w-9 text-slate-400" />
            <h2 className="mt-2.5 font-display text-base font-bold text-slate-900 dark:text-white">
              {activeFilterCount > 0 || searchQuery ? "No matching groups" : "No groups yet"}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
              {activeFilterCount > 0 || searchQuery
                ? "Try clearing your search or filters."
                : "Start a group to split bills transparently."}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredGroups.map((group, idx) => {
              const myMember = group.members.find((m) => m.isCurrentUser);
              const myBalance = myMember?.netBalance ?? 0;
              const transfers = computeGroupTransfers(group);
              const myGive = transfers.filter((t) => t.fromId === myMember?.id);
              const myReceive = transfers.filter((t) => t.toId === myMember?.id);

              const allLines = [
                ...myReceive.map((t) => ({
                  key: `r-${t.fromId}`,
                  text: `You will receive from ${t.from}`,
                  amount: formatCurrency(t.amount, group.currency),
                  positive: true,
                })),
                ...myGive.map((t) => ({
                  key: `g-${t.toId}`,
                  text: `You need to give ${t.to}`,
                  amount: formatCurrency(t.amount, group.currency),
                  positive: false,
                })),
              ];
              const visibleLines = allLines.slice(0, 3);
              const extraCount = allLines.length - visibleLines.length;

              const TileIcon =
                group.type === "TRIP"
                  ? Plane
                  : group.type === "ROOMMATE"
                    ? Home
                    : group.type === "FRIENDS"
                      ? Users
                      : ListChecks;
              const tileColor = TILE_COLORS[idx % TILE_COLORS.length];

              return (
                <div
                  key={group.id}
                  onClick={() => navigate(`/groups/${group.id}`)}
                  className="animate-page-enter overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-2xs transition hover:border-emerald-300 active:scale-[0.995] dark:border-zinc-800 dark:bg-zinc-900 cursor-pointer"
                >
                  <div className="flex items-start gap-3 p-3.5">
                  {/* LEFT CLEAN SOFT PASTEL ICON BADGE */}
                  <div
                    className={`flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl border border-black/5 ${tileColor} dark:border-white/10`}
                  >
                    <TileIcon className="h-6 w-6 stroke-[2]" />
                  </div>

                  {/* RIGHT GROUP DETAILS */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="truncate font-display text-base font-extrabold text-[#0f2924] dark:text-white">
                          {group.name}
                        </h2>
                        <p className="mt-0.5 text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                          {group.type === "CUSTOM" && group.customTypeLabel
                            ? group.customTypeLabel
                            : TYPE_LABELS[group.type]}{" "}
                          · {group.members.length} {group.members.length === 1 ? "member" : "members"} · Total{" "}
                          <span className="font-bold tabular-nums text-[#0f2924] dark:text-zinc-200">
                            {formatCurrency(group.totalSpend, group.currency)}
                          </span>
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/expenses?groupId=${group.id}`);
                          }}
                          title={`Add expense to ${group.name}`}
                          aria-label={`Add expense to ${group.name}`}
                          className="flex h-8 w-8 items-center justify-center rounded-full bg-[#e6f7f1] text-[#0f2924] hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditModal(group);
                          }}
                          aria-label={`Edit ${group.name}`}
                          className="flex h-8 w-8 items-center justify-center rounded-full bg-[#f8f7f4] text-slate-600 hover:bg-slate-200 dark:bg-zinc-800 dark:text-zinc-300 cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleGenerateShareToken(group.id);
                          }}
                          disabled={shareState.loadingId === group.id}
                          aria-label={`Share ${group.name}`}
                          className="flex h-8 w-8 items-center justify-center rounded-full bg-[#f8f7f4] text-slate-600 hover:bg-[#e6f7f1] hover:text-[#0f2924] dark:bg-zinc-800 dark:text-zinc-300 cursor-pointer disabled:opacity-50"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {group.budget && group.budget > 0 && (
                      <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-500 dark:text-zinc-400">
                        <Wallet className="h-3 w-3 shrink-0 text-emerald-700 dark:text-emerald-400" />
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-800">
                          <div
                            className={`animate-bar-grow h-full rounded-full ${
                              group.totalSpend > group.budget ? "bg-rose-500" : "bg-emerald-600"
                            }`}
                            style={{ width: `${Math.min(100, Math.round((group.totalSpend / group.budget) * 100))}%` }}
                          />
                        </div>
                        <span className="shrink-0 font-semibold tabular-nums">
                          {formatCurrency(group.totalSpend, group.currency)} / {formatCurrency(group.budget, group.currency)}
                        </span>
                      </div>
                    )}
                  </div>
                  </div>

                  {/* TICKET FOOTER STRIP: NET BALANCE + PER-MEMBER SINGLE-LINE BREAKDOWN */}
                  <div className="border-t border-dashed border-slate-200/80 bg-[#f8f7f4]/80 px-3.5 py-2.5 dark:border-zinc-800 dark:bg-zinc-950/60">
                    <div
                      className={`flex flex-nowrap items-center gap-1.5 text-[13.5px] font-extrabold tabular-nums ${
                        myBalance > 0.01
                          ? "text-emerald-700 dark:text-emerald-400"
                          : myBalance < -0.01
                            ? "text-orange-600 dark:text-orange-400"
                            : "text-[#0f2924] dark:text-emerald-300"
                      }`}
                    >
                      {myBalance > 0.01 ? (
                        <ArrowDownLeft className="h-4 w-4 shrink-0" />
                      ) : myBalance < -0.01 ? (
                        <ArrowUpRight className="h-4 w-4 shrink-0" />
                      ) : (
                        <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white">
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        </span>
                      )}
                      <span className="truncate">
                        {myBalance > 0.01
                          ? `You will receive ${formatCurrency(myBalance, group.currency)}`
                          : myBalance < -0.01
                            ? `You need to give ${formatCurrency(Math.abs(myBalance), group.currency)}`
                            : group.totalSpend === 0
                              ? "No expenses yet"
                              : "Settled up"}
                      </span>
                    </div>

                    {visibleLines.length > 0 && (
                      <div className="mt-1.5 divide-y divide-slate-200/60 border-t border-slate-200/60 pt-1 text-[13px] dark:divide-zinc-800 dark:border-zinc-800">
                        {visibleLines.map((line) => (
                          <div
                            key={line.key}
                            className="flex flex-nowrap items-center justify-between gap-2 py-1"
                          >
                            <span className="min-w-0 truncate text-slate-600 dark:text-zinc-300">
                              {line.text}
                            </span>
                            <span
                              className={`shrink-0 whitespace-nowrap font-bold tabular-nums ${
                                line.positive
                                  ? "text-emerald-700 dark:text-emerald-400"
                                  : "text-orange-600 dark:text-orange-400"
                              }`}
                            >
                              {line.amount}
                            </span>
                          </div>
                        ))}
                        {extraCount > 0 && (
                          <p className="pt-1 text-[11px] text-slate-400 dark:text-zinc-500">
                            Plus {extraCount} other {extraCount === 1 ? "balance" : "balances"}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            <div className="pt-2 text-center">

              <div className="mx-auto mt-5 flex max-w-xs flex-col items-center text-center">
                <svg
                  viewBox="0 0 200 100"
                  className="h-24 w-48 text-emerald-600 dark:text-emerald-400"
                  fill="none"
                  aria-hidden="true"
                >
                  <ellipse cx="100" cy="68" rx="74" ry="26" fill="currentColor" fillOpacity="0.1" />
                  <circle cx="62" cy="48" r="10" fill="currentColor" fillOpacity="0.55" />
                  <path d="M46 82c0-10 7-18 16-18s16 8 16 18" fill="currentColor" fillOpacity="0.55" />
                  <circle cx="138" cy="48" r="10" fill="currentColor" fillOpacity="0.55" />
                  <path d="M122 82c0-10 7-18 16-18s16 8 16 18" fill="currentColor" fillOpacity="0.55" />
                  <circle cx="100" cy="38" r="12" fill="currentColor" fillOpacity="0.85" />
                  <path d="M80 82c0-13 9-22 20-22s20 9 20 22" fill="currentColor" fillOpacity="0.85" />
                  <path d="M100 12v8M86 16l4 6M114 16l-4 6" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                </svg>
                <p className="mt-1 font-display text-sm font-extrabold text-[#0f2924] dark:text-white">
                  Split. Settle. Repeat.
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                  Create a group and start sharing expenses with your friends.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* START A NEW GROUP PILL BUTTON */}
        <div className="flex justify-center pt-2 pb-4">
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 rounded-full border border-[#0f2924]/20 bg-white px-5 py-2.5 text-xs font-bold text-[#0f2924] shadow-2xs transition hover:bg-[#e6f7f1] active:scale-95 dark:border-emerald-700/60 dark:bg-zinc-900 dark:text-emerald-300 dark:hover:bg-emerald-950/40 cursor-pointer"
          >
            <UserPlus className="h-4 w-4" />
            <span>Start a new group</span>
          </button>
        </div>
      </div>

      {/* FILTER & SORT MODAL (PORTALED TO BODY FOR MOBILE) */}
      {filterModalOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            onClick={() => setFilterModalOpen(false)}
            className="fixed inset-0 z-[95] flex items-end justify-center bg-slate-950/50 backdrop-blur-xs sm:items-center sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-page-enter max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl dark:border-zinc-800 dark:bg-zinc-900"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-zinc-800">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#e6f7f1] text-[#0f2924] dark:bg-emerald-950 dark:text-emerald-300">
                    <Filter className="h-4 w-4" />
                  </div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    Filter &amp; Sort Groups
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setFilterModalOpen(false)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-5 space-y-5">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                    Balance Status
                  </label>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {(
                      [
                        ["ALL", "All Balances"],
                        ["TO_RECEIVE", "To Receive"],
                        ["TO_GIVE", "To Give"],
                        ["SETTLED", "Settled Up"],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setDraftFilters((p) => ({ ...p, balance: id }))}
                        className={`h-9 rounded-xl border px-3 text-xs font-semibold transition cursor-pointer ${
                          draftFilters.balance === id
                            ? "border-[#0f2924] bg-[#0f2924] text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-zinc-950"
                            : "border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  Category
                </label>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(["ALL", "TRIP", "ROOMMATE", "FRIENDS", "CUSTOM"] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setDraftFilters((p) => ({ ...p, type: tab }))}
                      className={`h-8 rounded-xl border px-3 text-xs font-semibold transition cursor-pointer ${
                        draftFilters.type === tab
                          ? "border-slate-900 bg-slate-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                          : "border-slate-200 bg-slate-50/70 text-slate-600 hover:bg-slate-100 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
                      }`}
                    >
                      {tab === "ALL" ? "All" : TYPE_LABELS[tab]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  <ArrowUpDown className="h-3.5 w-3.5 text-indigo-500" />
                  Sort By
                </label>
                <select
                  value={draftFilters.sort}
                  onChange={(e) => setDraftFilters((p) => ({ ...p, sort: e.target.value as SortOption }))}
                  className="mt-2 h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800 outline-none focus:border-indigo-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200 cursor-pointer"
                >
                  <option value="DEFAULT">Default Order</option>
                  <option value="MY_SPEND_DESC">Highest Your Share</option>
                  <option value="GROUP_SPEND_DESC">Highest Group Total</option>
                  <option value="BALANCE_DESC">Highest Balance Due</option>
                </select>
              </div>
            </div>

            <div className="mt-6 flex items-center gap-2.5 border-t border-slate-100 pt-4 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => {
                  const reset = { type: "ALL" as const, balance: "ALL" as const, sort: "DEFAULT" as const };
                  setFilters(reset);
                  setDraftFilters(reset);
                  setFilterModalOpen(false);
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-zinc-800 dark:text-zinc-300 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
              <button
                type="button"
                onClick={() => {
                  setFilters(draftFilters);
                  setFilterModalOpen(false);
                }}
                className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0f2924] px-4 text-xs font-bold text-white hover:brightness-110 dark:bg-emerald-500 dark:text-zinc-950 cursor-pointer"
              >
                <Check className="h-4 w-4" />
                Apply
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* UNIFIED CREATE / EDIT GROUP MODAL (EDITORIAL MINT FULL PAGE ON MOBILE) */}
      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-[#f8f7f4] sm:items-center sm:bg-slate-950/50 sm:p-4 sm:backdrop-blur-xs dark:bg-zinc-950 sm:dark:bg-slate-950/50">
          <div className="animate-page-enter h-full w-full overflow-y-auto bg-[#f8f7f4] pb-24 sm:h-auto sm:max-h-[88dvh] sm:max-w-lg sm:rounded-3xl sm:border sm:border-slate-200 sm:bg-white sm:pb-5 sm:shadow-2xl dark:bg-zinc-950 sm:dark:border-zinc-800 sm:dark:bg-zinc-900">
            <div className="flex items-center justify-between bg-[#e6f7f1] px-5 py-4 dark:border-b dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#0f2924] text-white dark:bg-emerald-500 dark:text-zinc-950">
                  {modalMode === "CREATE" ? <Users className="h-5 w-5" /> : <Pencil className="h-5 w-5" />}
                </span>
                <div>
                  <h3 className="font-display text-lg font-extrabold text-[#0f2924] dark:text-white">
                    {modalMode === "CREATE" ? "Create New Group" : "Edit Group"}
                  </h3>
                  <p className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                    {modalMode === "CREATE" ? "Split bills & track budgets together" : "Update group details"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#0f2924] shadow-2xs hover:bg-slate-100 dark:bg-zinc-800 dark:text-zinc-300 cursor-pointer"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>

            <div className="p-5">
            {formError && (
              <div className="mb-4 flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <p>{formError}</p>
              </div>
            )}

            <form onSubmit={handleFormSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#0f2924] dark:text-zinc-300">
                  Group Name
                </label>
                <div className="relative mt-1.5">
                  <FolderKanban className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-emerald-700 dark:text-emerald-400" />
                  <input
                    required
                    placeholder="e.g. Manali Winter Trip"
                    value={formState.name}
                    onChange={(e) => setFormState((p) => ({ ...p, name: e.target.value }))}
                    className="h-11 w-full rounded-2xl border border-slate-200 bg-white pr-3.5 pl-10 text-sm font-medium outline-none focus:border-[#0f2924] dark:border-zinc-800 dark:bg-zinc-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0f2924] dark:text-zinc-300">
                  Group Type
                </label>
                <div className="mt-1.5 grid grid-cols-4 gap-2">
                  {(
                    [
                      { value: "TRIP", label: "Trip", Icon: Plane },
                      { value: "ROOMMATE", label: "Home", Icon: Home },
                      { value: "FRIENDS", label: "Friends", Icon: Users },
                      { value: "CUSTOM", label: "Custom", Icon: ListChecks },
                    ] as const
                  ).map(({ value, label, Icon }) => {
                    const active = formState.type === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setFormState((p) => ({ ...p, type: value }))}
                        className={`flex flex-col items-center justify-center gap-1 rounded-2xl border py-2.5 text-xs font-bold transition cursor-pointer ${
                          active
                            ? "border-[#0f2924] bg-[#0f2924] text-white shadow-2xs dark:border-emerald-500 dark:bg-emerald-500 dark:text-zinc-950"
                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0f2924] dark:text-zinc-300">
                    Currency
                  </label>
                  <select
                    value={formState.currency}
                    onChange={(e) => setFormState((p) => ({ ...p, currency: e.target.value }))}
                    className="mt-1.5 h-11 w-full rounded-2xl border border-slate-200 bg-white px-3.5 text-sm font-medium outline-none focus:border-[#0f2924] dark:border-zinc-800 dark:bg-zinc-900"
                  >
                    <option value="INR">INR (₹)</option>
                    <option value="USD">USD ($)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="GBP">GBP (£)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                    Budget (Optional)
                  </label>
                  <div className="relative mt-1.5">
                    <Wallet className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="number"
                      min="0"
                      step="any"
                      inputMode="decimal"
                      placeholder="e.g. 15000"
                      value={formState.budget}
                      onChange={(e) => setFormState((p) => ({ ...p, budget: e.target.value }))}
                      className="h-11 w-full rounded-2xl border border-slate-200 bg-slate-50/60 pr-3.5 pl-10 text-sm font-medium outline-none focus:border-purple-600 focus:bg-white dark:border-zinc-800 dark:bg-zinc-950 dark:focus:bg-zinc-900"
                    />
                  </div>
                </div>
              </div>

              {formState.type === "CUSTOM" && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 dark:border-indigo-800/60 dark:bg-indigo-950/30">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                    <Tag className="h-3.5 w-3.5" />
                    Custom Group Type Label
                  </label>
                  <input
                    required
                    placeholder="e.g. Office Lunch Club, Family Event"
                    value={formState.customTypeLabel}
                    onChange={(e) => setFormState((p) => ({ ...p, customTypeLabel: e.target.value }))}
                    className="mt-1.5 h-10 w-full rounded-xl border border-indigo-200 bg-white px-3 text-sm outline-none focus:border-indigo-500 dark:border-indigo-800 dark:bg-zinc-950"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                  Description (Optional)
                </label>
                <input
                  placeholder="Hotels, food & cabs"
                  value={formState.description}
                  onChange={(e) => setFormState((p) => ({ ...p, description: e.target.value }))}
                  className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-indigo-500 dark:border-zinc-800 dark:bg-zinc-950"
                />
              </div>

              {modalMode === "CREATE" && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                    Initial Member Emails (comma-separated)
                  </label>
                  <input
                    placeholder="rohan@example.com, ananya@example.com"
                    value={formState.inviteEmails}
                    onChange={(e) => setFormState((p) => ({ ...p, inviteEmails: e.target.value }))}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-indigo-500 dark:border-zinc-800 dark:bg-zinc-950"
                  />
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-zinc-400">
                    Only registered SplitMate users can be added.
                  </p>
                </div>
              )}

              <label className="flex items-center justify-between rounded-xl border border-slate-200 p-3 dark:border-zinc-800 cursor-pointer">
                <div>
                  <p className="text-xs font-semibold text-slate-800 dark:text-zinc-200">
                    Simplify Group Debts
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    Automatically minimize total repayments between members
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={formState.simplifyDebts}
                  onChange={(e) => setFormState((p) => ({ ...p, simplifyDebts: e.target.checked }))}
                  className="h-4 w-4 rounded text-indigo-600"
                />
              </label>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
                  className="h-10 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-600 dark:border-zinc-800 dark:text-zinc-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSubmitting}
                  className="inline-flex h-11 items-center gap-1.5 rounded-2xl bg-[#0f2924] px-6 text-sm font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-60 dark:bg-emerald-500 dark:text-zinc-950 cursor-pointer"
                >
                  {formSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  {formSubmitting
                    ? modalMode === "CREATE"
                      ? "Creating..."
                      : "Saving..."
                    : modalMode === "CREATE"
                      ? "Create Group"
                      : "Save Changes"}
                </button>
              </div>
            </form>
            </div>
          </div>
        </div>
      )}

      {/* SHARE MODAL */}
      <ShareModal
        groupId={shareState.groupId}
        isOpen={shareState.open}
        setIsOpen={(open) => setShareState((p) => ({ ...p, open }))}
        token={shareState.token}
      />
    </AppLayout>
  );
}
