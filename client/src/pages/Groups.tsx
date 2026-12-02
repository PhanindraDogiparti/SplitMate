import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpDown,
  ArrowUpRight,
  Check,
  Filter,
  FolderKanban,
  Loader2,
  Pencil,
  Plus,
  Receipt,
  RotateCcw,
  Scale,
  Share2,
  SlidersHorizontal,
  Tag,
  Users,
  X,
} from "lucide-react";
import AppLayout from "../components/AppLayout";
import ShareModal from "../components/ShareModal";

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
  simplifyDebts: boolean;
  inviteEmails: string;
}

const DEFAULT_FORM_STATE: GroupFormState = {
  name: "",
  description: "",
  type: "TRIP",
  customTypeLabel: "",
  currency: "INR",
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

export default function GroupsPage() {
  const navigate = useNavigate();

  const [groups, setGroups] = useState<GroupItem[]>([]);
  const [loading, setLoading] = useState(true);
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

  const fetchGroups = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/groups`, { headers: getAuthHeaders() });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.message || "Failed to load groups.");
      const list = Array.isArray(payload.data) ? payload.data : Array.isArray(payload) ? payload : [];
      setGroups(list.map((item: Record<string, unknown>) => normalizeGroupFromApi(item)));
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not connect to backend.`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchGroups();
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

  const filteredGroups = useMemo(() => {
    const filtered = groups.filter((g) => {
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
  }, [groups, filters]);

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

  const summaryCards = [
    {
      label: "Your Spend",
      value: formatCurrency(summary.personalSpend),
      sub: `Share across ${groups.length} groups`,
      icon: Receipt,
      accent: "border-slate-200/90 dark:border-zinc-800",
      iconBg: "bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-zinc-300",
      textColor: "text-slate-900 dark:text-white",
      titleColor: "text-slate-600 dark:text-zinc-300",
    },
    {
      label: "To Give",
      value: formatCurrency(summary.toGive),
      sub: "Total you owe in groups",
      icon: ArrowUpRight,
      accent: "border-rose-200/80 bg-rose-50/20 dark:border-rose-900/50 dark:bg-rose-950/10",
      iconBg: "bg-rose-100/80 text-rose-600 dark:bg-rose-950 dark:text-rose-400",
      textColor: "text-rose-600 dark:text-rose-400",
      titleColor: "text-rose-600 dark:text-rose-400",
    },
    {
      label: "To Receive",
      value: formatCurrency(summary.toReceive),
      sub: "Total friends owe you",
      icon: ArrowDownLeft,
      accent: "border-emerald-200/80 bg-emerald-50/20 dark:border-emerald-900/50 dark:bg-emerald-950/10",
      iconBg: "bg-emerald-100/80 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400",
      textColor: "text-emerald-600 dark:text-emerald-400",
      titleColor: "text-emerald-600 dark:text-emerald-400",
    },
    {
      label: "Net Position",
      value:
        summary.netBalance > 0
          ? `+${formatCurrency(summary.netBalance)}`
          : summary.netBalance < 0
            ? `-${formatCurrency(Math.abs(summary.netBalance))}`
            : "₹0.00",
      sub: summary.netBalance > 0 ? "Net receivable" : summary.netBalance < 0 ? "Net payable" : "All settled",
      icon: Scale,
      accent: "border-indigo-200/80 bg-indigo-50/20 dark:border-indigo-900/50 dark:bg-indigo-950/10",
      iconBg: "bg-indigo-100/80 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400",
      textColor:
        summary.netBalance > 0
          ? "text-emerald-600 dark:text-emerald-400"
          : summary.netBalance < 0
            ? "text-rose-600 dark:text-rose-400"
            : "text-slate-800 dark:text-zinc-200",
      titleColor: "text-indigo-600 dark:text-indigo-400",
    },
  ];

  return (
    <AppLayout
      title="My Groups & Balances"
      subtitle="Track your personal share, group totals, and simplified settlements"
      headerActions={
        <button
          onClick={openCreateModal}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Create Group
        </button>
      }
    >
      <div className="space-y-6">
        {error && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={fetchGroups}
              className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* SUMMARY BANNER */}
        <section className="grid grid-cols-2 gap-2.5 sm:gap-4 xl:grid-cols-4">
          {summaryCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className={`rounded-xl border bg-white p-3.5 shadow-2xs transition sm:rounded-2xl sm:p-5 dark:bg-zinc-900 ${card.accent}`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className={`truncate text-[10px] font-bold uppercase tracking-wider sm:text-xs ${card.titleColor}`}>
                    {card.label}
                  </span>
                  <span className={`hidden h-8 w-8 items-center justify-center rounded-xl sm:flex ${card.iconBg}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                </div>
                <p className={`mt-1.5 truncate font-display text-base font-extrabold tabular-nums sm:mt-2.5 sm:text-2xl ${card.textColor}`}>
                  {card.value}
                </p>
                <p className="mt-0.5 truncate text-[10px] text-slate-500 sm:mt-1 sm:text-xs dark:text-zinc-400">
                  {card.sub}
                </p>
              </div>
            );
          })}
        </section>

        {/* FILTER & SORT CONTROLS */}
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-slate-500 dark:text-zinc-400">
            Showing {filteredGroups.length} of {groups.length} groups
          </p>
          <div className="flex items-center gap-2">
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={() => setFilters({ type: "ALL", balance: "ALL", sort: "DEFAULT" })}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setDraftFilters(filters);
                setFilterModalOpen(true);
              }}
              className={`inline-flex h-9 items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition cursor-pointer ${
                activeFilterCount > 0
                  ? "border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Filter &amp; Sort</span>
              {activeFilterCount > 0 && (
                <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-indigo-600 px-1 text-[10px] font-bold text-white">
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* GROUP CARDS GRID */}
        {loading ? (
          <div className="flex items-center justify-center rounded-3xl border border-slate-200 bg-white p-14 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center gap-2.5 text-sm font-medium text-slate-600 dark:text-zinc-300">
              <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
              <span>Loading groups...</span>
            </div>
          </div>
        ) : filteredGroups.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-zinc-800 dark:bg-zinc-900">
            <FolderKanban className="mx-auto h-10 w-10 text-slate-400" />
            <h2 className="mt-3 font-display text-lg font-bold text-slate-900 dark:text-white">
              {activeFilterCount > 0 ? "No matching groups found" : "No groups yet"}
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
              {activeFilterCount > 0
                ? "Try resetting your filters or create a new group."
                : "Create your first group to start splitting expenses."}
            </p>
            <button
              onClick={
                activeFilterCount > 0
                  ? () => setFilters({ type: "ALL", balance: "ALL", sort: "DEFAULT" })
                  : openCreateModal
              }
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 cursor-pointer"
            >
              {activeFilterCount > 0 ? <RotateCcw className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {activeFilterCount > 0 ? "Reset Filters" : "Create First Group"}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {filteredGroups.map((group) => {
              const myMember = group.members.find((m) => m.isCurrentUser);
              const myBalance = myMember?.netBalance ?? 0;
              const transfers = computeGroupTransfers(group);
              const myGive = transfers.filter((t) => t.fromId === myMember?.id);
              const myReceive = transfers.filter((t) => t.toId === myMember?.id);
              const badgeText = group.type === "CUSTOM" && group.customTypeLabel ? group.customTypeLabel : TYPE_LABELS[group.type];

              return (
                <div
                  key={group.id}
                  onClick={() => navigate(`/groups/${group.id}`)}
                  className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-indigo-700 cursor-pointer"
                >
                  <div
                    className={`h-1.5 w-full ${
                      myBalance > 0
                        ? "bg-emerald-500"
                        : myBalance < 0
                          ? "bg-rose-500"
                          : "bg-slate-200 dark:bg-zinc-800"
                    }`}
                  />

                  <div className="flex flex-1 flex-col justify-between p-5">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                          {group.type === "CUSTOM" && <Tag className="h-3 w-3" />}
                          {badgeText}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-zinc-400">
                          <Users className="h-3.5 w-3.5" />
                          {group.members.length}
                        </span>
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-2">
                        <h2 className="truncate font-display text-lg font-bold text-slate-900 transition-colors group-hover:text-indigo-600 dark:text-white dark:group-hover:text-indigo-400">
                          {group.name}
                        </h2>
                        <ArrowRight className="h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-indigo-500 dark:text-zinc-600" />
                      </div>
                      <p className="mt-0.5 line-clamp-1 text-xs text-slate-500 dark:text-zinc-400">
                        {group.description}
                      </p>

                      {/* SPEND METRICS */}
                      <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 dark:border-zinc-800 dark:bg-zinc-950/60">
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Your Share</p>
                          <p className="mt-0.5 font-display text-sm font-extrabold text-slate-900 tabular-nums dark:text-white">
                            {formatCurrency(group.myTotalShare, group.currency)}
                          </p>
                        </div>
                        <div className="border-l border-slate-200/80 pl-2.5 dark:border-zinc-800">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Group Total</p>
                          <p className="mt-0.5 font-display text-sm font-extrabold text-indigo-600 tabular-nums dark:text-indigo-400">
                            {formatCurrency(group.totalSpend, group.currency)}
                          </p>
                        </div>
                      </div>

                      {/* BALANCE STATUS */}
                      <div
                        className={`mt-3 rounded-xl border p-3 ${
                          myBalance > 0
                            ? "border-emerald-200/80 bg-emerald-50/70 dark:border-emerald-900/50 dark:bg-emerald-950/30"
                            : myBalance < 0
                              ? "border-rose-200/80 bg-rose-50/70 dark:border-rose-900/50 dark:bg-rose-950/30"
                              : "border-slate-200/80 bg-slate-50/80 dark:border-zinc-800 dark:bg-zinc-950/60"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-300">
                            {myBalance > 0 ? "To Receive" : myBalance < 0 ? "To Give" : "Status"}
                          </span>
                          <span
                            className={`font-display text-sm font-extrabold tabular-nums ${
                              myBalance > 0
                                ? "text-emerald-600 dark:text-emerald-400"
                                : myBalance < 0
                                  ? "text-rose-600 dark:text-rose-400"
                                  : "text-slate-600 dark:text-zinc-400"
                            }`}
                          >
                            {myBalance !== 0 ? formatCurrency(Math.abs(myBalance), group.currency) : "Settled Up"}
                          </span>
                        </div>

                        {(myGive.length > 0 || myReceive.length > 0) && (
                          <div
                            className={`mt-2 space-y-1 border-t pt-2 text-[11px] ${
                              myGive.length > 0
                                ? "border-rose-200/60 text-rose-700 dark:border-rose-900/40 dark:text-rose-300"
                                : "border-emerald-200/60 text-emerald-700 dark:border-emerald-900/40 dark:text-emerald-300"
                            }`}
                          >
                            {myGive.map((t, idx) => (
                              <div key={idx} className="flex justify-between">
                                <span>Pay {t.to}</span>
                                <span className="font-bold tabular-nums">{formatCurrency(t.amount, group.currency)}</span>
                              </div>
                            ))}
                            {myReceive.map((t, idx) => (
                              <div key={idx} className="flex justify-between">
                                <span>From {t.from}</span>
                                <span className="font-bold tabular-nums">+{formatCurrency(t.amount, group.currency)}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* FOOTER WITH AVATAR STACK & ACTIONS */}
                    <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-zinc-800">
                      <div className="flex -space-x-1.5 overflow-hidden">
                        {group.members.slice(0, 4).map((m) => (
                          <div
                            key={m.id}
                            title={m.name}
                            className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-100 text-[10px] font-bold text-indigo-700 ring-2 ring-white dark:bg-indigo-950 dark:text-indigo-300 dark:ring-zinc-900"
                          >
                            {m.name.charAt(0).toUpperCase()}
                          </div>
                        ))}
                        {group.members.length > 4 && (
                          <div className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-[10px] font-bold text-slate-600 ring-2 ring-white dark:bg-zinc-800 dark:text-zinc-300 dark:ring-zinc-900">
                            +{group.members.length - 4}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditModal(group);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 cursor-pointer"
                        >
                          <Pencil className="h-3 w-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleGenerateShareToken(group.id);
                          }}
                          disabled={shareState.loadingId === group.id}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 cursor-pointer disabled:opacity-50"
                        >
                          <Share2 className="h-3 w-3" />
                          <span>{shareState.loadingId === group.id ? "..." : "Share"}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* FILTER & SORT MODAL */}
      {filterModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-xs sm:items-center sm:p-4">
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 shadow-2xl sm:rounded-3xl dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-zinc-800">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400">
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
                          ? "border-indigo-600 bg-indigo-600 text-white"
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
                className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white hover:bg-indigo-700 cursor-pointer"
              >
                <Check className="h-4 w-4" />
                Apply
              </button>
            </div>
          </div>
        </div>
      )}

      {/* UNIFIED CREATE / EDIT GROUP MODAL */}
      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-xs sm:items-center sm:p-4">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-zinc-800">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {modalMode === "CREATE" ? "Create New Group" : "Edit Group"}
              </h3>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {formError && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <p>{formError}</p>
              </div>
            )}

            <form onSubmit={handleFormSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                  Group Name
                </label>
                <input
                  required
                  placeholder="e.g. Manali Winter Trip"
                  value={formState.name}
                  onChange={(e) => setFormState((p) => ({ ...p, name: e.target.value }))}
                  className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-indigo-500 dark:border-zinc-800 dark:bg-zinc-950"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                    Group Type
                  </label>
                  <select
                    value={formState.type}
                    onChange={(e) => setFormState((p) => ({ ...p, type: e.target.value as GroupType }))}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-indigo-500 dark:border-zinc-800 dark:bg-zinc-950"
                  >
                    <option value="TRIP">Trip</option>
                    <option value="ROOMMATE">Roommate</option>
                    <option value="FRIENDS">Friends</option>
                    <option value="CUSTOM">Custom</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                    Currency
                  </label>
                  <select
                    value={formState.currency}
                    onChange={(e) => setFormState((p) => ({ ...p, currency: e.target.value }))}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-indigo-500 dark:border-zinc-800 dark:bg-zinc-950"
                  >
                    <option value="INR">INR (₹)</option>
                    <option value="USD">USD ($)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="GBP">GBP (£)</option>
                  </select>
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
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 cursor-pointer"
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