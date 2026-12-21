import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpDown,
  BarChart3,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  Filter,
  HandCoins,
  Handshake,
  Home,
  ListChecks,
  Loader2,
  Mail,
  Plane,
  Plus,
  Receipt,
  RotateCcw,
  Scale,
  Search,
  Shield,
  SlidersHorizontal,
  Share2,
  Sparkles,
  Sun,
  Moon,
  Tag,
  Trash2,
  UserPlus,
  Users,
  Wallet,
  X,
} from "lucide-react";
import AppLayout from "../components/AppLayout";
import GroupSettlementSection, {
  type CompletedSettlementItem,
} from "../components/GroupSettlementSection";
import GroupBillsSection, {
  type DeletedExpenseItem,
  type ExpenseAllocationItem,
  type GroupExpenseItem,
  type SplitMethod,
} from "../components/GroupBillsSection";

const EditExpenseModal = lazy(() => import("../components/EditExpenseModal"));
const GroupMembersModal = lazy(() => import("../components/GroupMembersModal"));
const ShareModal = lazy(() => import("../components/ShareModal"));

const API_BASE_URL = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

type GroupType = "TRIP" | "ROOMMATE" | "FRIENDS" | "CUSTOM";
type ExpenseSortOption = "RECENT" | "AMOUNT_DESC" | "AMOUNT_ASC" | "MY_SHARE_DESC";
type DateFilterOption = "ALL" | "TODAY" | "LAST_7_DAYS" | "THIS_MONTH" | "CUSTOM";
type MobileTab = "SETTLE" | "EXPENSES" | "MEMBERS";

const REOPEN_WINDOW_MS = 24 * 60 * 60 * 1000;

interface GroupMemberItem {
  id: string;
  name: string;
  email: string;
  upiId?: string;
  isCurrentUser: boolean;
  role: "ADMIN" | "MEMBER";
  netBalance: number;
}

interface GroupDetailData {
  id: string;
  name: string;
  description: string;
  type: GroupType;
  customTypeLabel?: string;
  currency: string;
  budget?: number;
  simplifyDebts: boolean;
  members: GroupMemberItem[];
  expenses: GroupExpenseItem[];
  completedSettlements: CompletedSettlementItem[];
  deletedExpenses?: DeletedExpenseItem[];
}

interface SettlementToastData {
  id: number;
  headline: string;
  subtext: string;
  amountLabel?: string;
}

function getAuthHeaders(): HeadersInit {
  const token = localStorage.getItem("splitmate_token");
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

function getCurrentUserEmail(): string {
  try {
    const user = JSON.parse(localStorage.getItem("splitmate_user") || "{}");
    return typeof user.email === "string" ? user.email.trim().toLowerCase() : "";
  } catch {
    return "";
  }
}

function normalizeGroupType(rawType: unknown): GroupType {
  const upper = String(rawType || "FRIENDS").toUpperCase();
  if (upper === "TRIP" || upper === "ROOMMATE" || upper === "FRIENDS" || upper === "CUSTOM") {
    return upper;
  }
  return "CUSTOM";
}

function normalizeSplitMethod(rawSplit: unknown): SplitMethod {
  const upper = String(rawSplit || "EQUAL").toUpperCase();
  if (upper === "EQUAL" || upper === "EXACT" || upper === "PERCENTAGE" || upper === "SHARES") {
    return upper;
  }
  return "EQUAL";
}

function getExpenseVersionToken(expenses: GroupExpenseItem[]): string {
  const latestUpdatedAt = expenses.reduce((latest, expense) => {
    const updatedAt = expense.updatedAt || "";
    return updatedAt > latest ? updatedAt : latest;
  }, "");
  return `${expenses.length}:${latestUpdatedAt}`;
}

function parseSortableTimestamp(rawPrimary: unknown, rawFallback: unknown): number {
  for (const candidate of [rawPrimary, rawFallback]) {
    if (typeof candidate === "number" && Number.isFinite(candidate)) return candidate;
    if (typeof candidate === "string" && candidate.trim()) {
      const parsed = Date.parse(candidate.trim());
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return 0;
}

function normalizeGroupDetail(raw: Record<string, unknown>, fallbackId: string): GroupDetailData {
  const currentUserEmail = getCurrentUserEmail();
  const rawMembers = Array.isArray(raw.members) ? raw.members : [];
  const members: GroupMemberItem[] = rawMembers.map((m, idx) => {
    const memberObj = (m && typeof m === "object" ? m : {}) as Record<string, unknown>;
    const nestedUser =
      memberObj.user && typeof memberObj.user === "object"
        ? (memberObj.user as Record<string, unknown>)
        : {};
    const rawId = String(memberObj.userId ?? memberObj.id ?? memberObj._id ?? `m_${idx}`);
    const email = String(memberObj.email ?? nestedUser.email ?? "");
    const isCurrentUser =
      memberObj.isCurrentUser === true ||
      rawId === "you" ||
      rawId === "current_user" ||
      (Boolean(currentUserEmail) && email.trim().toLowerCase() === currentUserEmail);

    return {
      id: rawId,
      name: String(
        memberObj.name ??
          memberObj.fullName ??
          nestedUser.name ??
          nestedUser.fullName ??
          (isCurrentUser ? "You" : `Member ${idx + 1}`)
      ),
      email,
      upiId: memberObj.upiId ? String(memberObj.upiId) : undefined,
      isCurrentUser,
      role: String(memberObj.role || "MEMBER").toUpperCase() === "ADMIN" ? "ADMIN" : "MEMBER",
      netBalance: Number(memberObj.netBalance ?? memberObj.balance ?? 0) || 0,
    };
  });

  const currentUserId = members.find((member) => member.isCurrentUser)?.id;
  const memberNameMap = new Map(members.map((m) => [m.id, m.name]));

  const rawExpenses = Array.isArray(raw.expenses) ? raw.expenses : [];
  const expenses: GroupExpenseItem[] = rawExpenses.map((e, idx) => {
    const expObj = (e && typeof e === "object" ? e : {}) as Record<string, unknown>;
    const settledAtRaw = expObj.settledAt;
    const settledAt =
      typeof settledAtRaw === "number"
        ? settledAtRaw
        : settledAtRaw
          ? new Date(String(settledAtRaw)).getTime() || undefined
          : undefined;
    const totalAmount = Number(expObj.totalAmount ?? expObj.amount ?? 0) || 0;

    const rawPayers = Array.isArray(expObj.payers) ? expObj.payers : [];
    const payers: ExpenseAllocationItem[] = rawPayers.map((payer) => {
      const payerObj = (payer && typeof payer === "object" ? payer : {}) as Record<string, unknown>;
      const mId = String(payerObj.memberId ?? payerObj.member_id ?? "");
      return {
        memberId: mId,
        memberName: String(
          payerObj.memberName ?? payerObj.name ?? memberNameMap.get(mId) ?? "Member"
        ),
        amount: Number(payerObj.amount ?? 0) || 0,
      };
    });

    const rawSplits = Array.isArray(expObj.splits) ? expObj.splits : [];
    const splits: ExpenseAllocationItem[] = rawSplits.map((split) => {
      const splitObj = (split && typeof split === "object" ? split : {}) as Record<string, unknown>;
      const mId = String(splitObj.memberId ?? splitObj.member_id ?? "");
      return {
        memberId: mId,
        memberName: String(
          splitObj.memberName ?? splitObj.name ?? memberNameMap.get(mId) ?? "Member"
        ),
        amount: Number(splitObj.amount ?? 0) || 0,
      };
    });

    const paidById = String(expObj.paidByMemberId ?? expObj.paidById ?? payers[0]?.memberId ?? "you");
    if (payers.length === 0) {
      payers.push({
        memberId: paidById,
        memberName: String(expObj.paidByName ?? expObj.paidBy ?? memberNameMap.get(paidById) ?? "Member"),
        amount: totalAmount,
      });
    }
    const yourShare =
      splits.find((split) => split.memberId === currentUserId)?.amount ??
      (Number(expObj.yourShare ?? 0) || 0);

    const rawSettled = expObj.isSettled ?? expObj.settled;
    const isSettled =
      rawSettled === true ||
      rawSettled === 1 ||
      String(rawSettled ?? "").trim().toLowerCase() === "true";

    const createdAtStr = String(expObj.createdAt ?? expObj.date ?? "");
    const timestamp = parseSortableTimestamp(expObj.createdAt ?? expObj.date, expObj.updatedAt);

    return {
      id: String(expObj.id ?? expObj._id ?? `ge_${idx}`),
      title: String(expObj.title ?? expObj.description ?? "Expense"),
      category: String(expObj.category ?? "Other"),
      paidById,
      paidByName: String(expObj.paidByName ?? expObj.paidBy ?? "Member"),
      totalAmount,
      yourShare,
      payers,
      splits,
      splitType: normalizeSplitMethod(expObj.splitType ?? expObj.splitMethod),
      paymentMethod: String(expObj.paymentMethod ?? "UPI"),
      date: String(expObj.date ?? expObj.createdAt ?? ""),
      createdAt: createdAtStr,
      timestamp,
      notes: expObj.notes ? String(expObj.notes) : undefined,
      isSettled,
      settledAt,
      updatedAt: String(expObj.updatedAt ?? expObj.createdAt ?? ""),
    };
  });

  const rawSettlements = Array.isArray(raw.completedSettlements)
    ? raw.completedSettlements
    : Array.isArray(raw.settlements)
      ? raw.settlements
      : [];

  const completedSettlements: CompletedSettlementItem[] = rawSettlements.map((s, idx) => {
    const sObj = (s && typeof s === "object" ? s : {}) as Record<string, unknown>;
    return {
      id: String(sObj.id ?? sObj._id ?? `cs_${idx}`),
      fromId: sObj.fromMemberId ? String(sObj.fromMemberId) : sObj.fromId ? String(sObj.fromId) : undefined,
      from: String(sObj.from ?? sObj.fromName ?? "Member"),
      toId: sObj.toMemberId ? String(sObj.toMemberId) : sObj.toId ? String(sObj.toId) : undefined,
      to: String(sObj.to ?? sObj.toName ?? "Member"),
      amount: Number(sObj.amount ?? 0) || 0,
      remainingAfter: sObj.remainingAfter !== undefined ? Number(sObj.remainingAfter) || 0 : undefined,
      method: String(sObj.method ?? "UPI"),
      referenceId: sObj.referenceId ? String(sObj.referenceId) : undefined,
      completedAt: String(sObj.completedAt ?? sObj.createdAt ?? "Just now"),
    };
  });

  return {
    id: String(raw.id ?? raw._id ?? fallbackId),
    name: String(raw.name ?? "Group"),
    description: String(raw.description ?? "Shared group expenses"),
    type: normalizeGroupType(raw.type),
    customTypeLabel: raw.customTypeLabel ? String(raw.customTypeLabel) : undefined,
    currency: String(raw.currency ?? "INR"),
    budget: Number(raw.budget) > 0 ? Number(raw.budget) : undefined,
    simplifyDebts: raw.simplifyDebts !== false,
    members:
      members.length > 0
        ? members
        : [{ id: "you", name: "You", email: "", isCurrentUser: true, role: "ADMIN", netBalance: 0 }],
    expenses,
    completedSettlements,
    deletedExpenses: Array.isArray(raw.deletedExpenses)
      ? raw.deletedExpenses.map((d: Record<string, unknown>, i: number) => ({
          id: String(d.id ?? `del_${i}`),
          title: String(d.title ?? "Deleted expense"),
          totalAmount: Number(d.totalAmount ?? 0),
          currency: String(d.currency ?? raw.currency ?? "INR"),
          deletedAt: String(d.deletedAt ?? ""),
        }))
      : [],
  };
}

function formatINR(value: number, currency = "INR"): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function parseExpenseDate(dateStr: string): Date | null {
  const clean = dateStr.trim().toLowerCase();
  if (clean === "today" || clean === "just now") {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }
  if (clean === "yesterday") {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  }
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

export default function GroupDetailsPage() {
  const { groupId } = useParams<{ groupId: string }>();
  const navigate = useNavigate();
  const resolvedGroupId = groupId || "";

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [mobileTab, setMobileTab] = useState<MobileTab>("EXPENSES");

  useEffect(() => {
    if (mobileTab === "EXPENSES") return;
    window.history.pushState({ splitmateOverlay: mobileTab }, "");
    const handlePopState = () => {
      setMobileTab("EXPENSES");
    };
    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, [mobileTab]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const groupCacheKey = resolvedGroupId ? `splitmate_group_cache:${resolvedGroupId}` : "";
  const [group, setGroup] = useState<GroupDetailData | null>(() => {
    if (!groupCacheKey) return null;
    try {
      const cached = localStorage.getItem(groupCacheKey);
      return cached ? (JSON.parse(cached) as GroupDetailData) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState<boolean>(() => !group);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const groupExpenseVersionRef = useRef<string | null>(null);

  const fetchGroupDetail = useCallback(async (showLoading = true) => {
    if (!resolvedGroupId) {
      setLoadError("Missing group ID.");
      if (showLoading) setLoading(false);
      return;
    }

    if (showLoading && !group) setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/groups/${resolvedGroupId}`, {
        headers: getAuthHeaders(),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.message || "Failed to load group details.");

      const rawData =
        payload.data && typeof payload.data === "object"
          ? (payload.data as Record<string, unknown>)
          : (payload as Record<string, unknown>);
      const nextGroup = normalizeGroupDetail(rawData, resolvedGroupId);
      groupExpenseVersionRef.current = getExpenseVersionToken(nextGroup.expenses);
      setGroup(nextGroup);
      try {
        localStorage.setItem(groupCacheKey, JSON.stringify(nextGroup));
      } catch {
        // ignore storage quota errors
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : `Could not connect to backend at ${API_BASE_URL}.`;
      if (showLoading && !group) setLoadError(message);
      else if (!showLoading) throw new Error(message);
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [resolvedGroupId, groupCacheKey]);

  useEffect(() => {
    fetchGroupDetail();
  }, [fetchGroupDetail]);

  useEffect(() => {
    if (!group || group.id !== resolvedGroupId) return;

    let active = true;
    let checking = false;
    const checkForExpenseUpdates = async () => {
      if (!active || checking || document.visibilityState !== "visible") return;
      checking = true;
      try {
        const response = await fetch(
          `${API_BASE_URL}/api/v1/groups/${encodeURIComponent(resolvedGroupId)}/expense-version`,
          { headers: getAuthHeaders(), cache: "no-store" }
        );
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || "Failed to check updates.");
        if (!active) return;

        const data =
          payload.data && typeof payload.data === "object"
            ? (payload.data as Record<string, unknown>)
            : {};
        const expenseCount = Number(data.count);
        const latestUpdatedAt = typeof data.latestUpdatedAt === "string" ? data.latestUpdatedAt : "";
        if (!Number.isInteger(expenseCount) || expenseCount < 0) {
          throw new Error("Invalid group update response.");
        }

        const nextVersion = `${expenseCount}:${latestUpdatedAt}`;
        if (groupExpenseVersionRef.current !== null && nextVersion !== groupExpenseVersionRef.current) {
          await fetchGroupDetail(false);
        } else if (groupExpenseVersionRef.current === null) {
          groupExpenseVersionRef.current = nextVersion;
        }
        if (active) setSyncError(null);
      } catch (err) {
        if (active) {
          setSyncError(
            err instanceof Error
              ? `Sync warning: ${err.message}`
              : "Could not sync latest updates. Retrying..."
          );
        }
      } finally {
        checking = false;
      }
    };

    const timer = window.setInterval(() => void checkForExpenseUpdates(), 20_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void checkForExpenseUpdates();
    };
    const onManualRefresh = () => void fetchGroupDetail(false);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    window.addEventListener("splitmate:expenses-updated", onManualRefresh);

    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("splitmate:expenses-updated", onManualRefresh);
    };
  }, [fetchGroupDetail, group?.id, resolvedGroupId]);

  // Filters & Sort
  const [filterModalOpen, setFilterModalOpen] = useState(false);
  const [expenseFilter, setExpenseFilter] = useState<"ALL" | "PENDING" | "COMPLETED">("ALL");
  const [paidByFilter, setPaidByFilter] = useState<string>("ALL");
  const [splitTypeFilter, setSplitTypeFilter] = useState<"ALL" | SplitMethod>("ALL");
  const [dateFilter, setDateFilter] = useState<DateFilterOption>("ALL");
  const [customFromDate, setCustomFromDate] = useState<string>("");
  const [customToDate, setCustomToDate] = useState<string>("");
  const [expenseSort, setExpenseSort] = useState<ExpenseSortOption>("RECENT");
  const [searchExpense, setSearchExpense] = useState("");

  const [draftStatus, setDraftStatus] = useState<"ALL" | "PENDING" | "COMPLETED">("ALL");
  const [draftPaidBy, setDraftPaidBy] = useState<string>("ALL");
  const [draftSplitType, setDraftSplitType] = useState<"ALL" | SplitMethod>("ALL");
  const [draftDateFilter, setDraftDateFilter] = useState<DateFilterOption>("ALL");
  const [draftFromDate, setDraftFromDate] = useState<string>("");
  const [draftToDate, setDraftToDate] = useState<string>("");
  const [draftSort, setDraftSort] = useState<ExpenseSortOption>("RECENT");

  const [copiedSummary, setCopiedSummary] = useState(false);
  const [balancesExpanded, setBalancesExpanded] = useState(true);
  const [darkMode, setDarkMode] = useState<boolean>(() =>
    document.documentElement.classList.contains("dark") ||
    localStorage.getItem("splitmate_theme") === "dark",
  );

  const toggleTheme = () => {
    const next = !darkMode;
    setDarkMode(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("splitmate_theme", next ? "dark" : "light");
  };
  const [alertBanner, setAlertBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [settlementError, setSettlementError] = useState<string | null>(null);
  const [celebrationToast, setCelebrationToast] = useState<SettlementToastData | null>(null);
  const [recentlySettledIds, setRecentlySettledIds] = useState<Record<string, boolean>>({});

  const [editingExpense, setEditingExpense] = useState<GroupExpenseItem | null>(null);
  const [membersModalOpen, setMembersModalOpen] = useState(false);
  const [newMemberEmail, setNewMemberEmail] = useState("");
  const [addingMember, setAddingMember] = useState(false);
  const [memberActionError, setMemberActionError] = useState<string | null>(null);
  const [memberActionSuccess, setMemberActionSuccess] = useState<string | null>(null);
  const [removingMemberId, setRemovingMemberId] = useState<string | null>(null);
  const [memberSearch, setMemberSearch] = useState("");
  const [copiedMemberEmail, setCopiedMemberEmail] = useState<string | null>(null);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [shareToken, setShareToken] = useState<string | null>(null);
  const [generatingToken, setGeneratingToken] = useState(false);

  function triggerSuccessAnimation(data: Omit<SettlementToastData, "id">, highlightId?: string) {
    const toastId = Date.now();
    setCelebrationToast({ ...data, id: toastId });
    if (highlightId) {
      setRecentlySettledIds((prev) => ({ ...prev, [highlightId]: true }));
      window.setTimeout(() => {
        setRecentlySettledIds((prev) => {
          const next = { ...prev };
          delete next[highlightId];
          return next;
        });
      }, 2200);
    }
    window.setTimeout(() => {
      setCelebrationToast((current) => (current?.id === toastId ? null : current));
    }, 3000);
  }

  const membersList = group?.members ?? [];
  const expensesList = group?.expenses ?? [];
  const settlementsList = group?.completedSettlements ?? [];
  const currencyCode = group?.currency ?? "INR";
  const currentUserMember = membersList.find((member) => member.isCurrentUser);
  const currentUserMemberId = currentUserMember?.id;

  const isGroupCreator = useMemo(() => {
    const currentUserEmail = getCurrentUserEmail();
    return Boolean(
      currentUserEmail &&
        membersList.some(
          (member) => member.role === "ADMIN" && member.email.trim().toLowerCase() === currentUserEmail
        )
    );
  }, [membersList]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (expenseFilter !== "ALL") count++;
    if (paidByFilter !== "ALL") count++;
    if (splitTypeFilter !== "ALL") count++;
    if (dateFilter !== "ALL") count++;
    if (expenseSort !== "RECENT") count++;
    return count;
  }, [expenseFilter, paidByFilter, splitTypeFilter, dateFilter, expenseSort]);

  function openFilterModal() {
    setDraftStatus(expenseFilter);
    setDraftPaidBy(paidByFilter);
    setDraftSplitType(splitTypeFilter);
    setDraftDateFilter(dateFilter);
    setDraftFromDate(customFromDate);
    setDraftToDate(customToDate);
    setDraftSort(expenseSort);
    setFilterModalOpen(true);
  }

  function applyFilterModal() {
    setExpenseFilter(draftStatus);
    setPaidByFilter(draftPaidBy);
    setSplitTypeFilter(draftSplitType);
    setDateFilter(draftDateFilter);
    setCustomFromDate(draftFromDate);
    setCustomToDate(draftToDate);
    setExpenseSort(draftSort);
    setFilterModalOpen(false);
  }

  function resetAllFilters() {
    setExpenseFilter("ALL");
    setPaidByFilter("ALL");
    setSplitTypeFilter("ALL");
    setDateFilter("ALL");
    setCustomFromDate("");
    setCustomToDate("");
    setExpenseSort("RECENT");
    setSearchExpense("");
    setDraftStatus("ALL");
    setDraftPaidBy("ALL");
    setDraftSplitType("ALL");
    setDraftDateFilter("ALL");
    setDraftFromDate("");
    setDraftToDate("");
    setDraftSort("RECENT");
    setFilterModalOpen(false);
  }

  const totalGroupSpend = useMemo(
    () => expensesList.reduce((sum, e) => sum + e.totalAmount, 0),
    [expensesList]
  );

  const myPersonalGroupSpend = useMemo(
    () => Math.round(expensesList.reduce((sum, e) => sum + (e.yourShare || 0), 0) * 100) / 100,
    [expensesList]
  );

  const myNetBalance = currentUserMember?.netBalance ?? 0;

  const totalGroupSettled = useMemo(
    () => settlementsList.reduce((sum, s) => sum + s.amount, 0),
    [settlementsList]
  );

  const memberSettlementStats = useMemo(() => {
    const map: Record<string, { paidOut: number; received: number }> = {};
    membersList.forEach((m) => {
      map[m.id] = { paidOut: 0, received: 0 };
    });
    settlementsList.forEach((cs) => {
      const fromMember = membersList.find((m) => m.id === cs.fromId || m.name === cs.from);
      const toMember = membersList.find((m) => m.id === cs.toId || m.name === cs.to);
      if (fromMember && map[fromMember.id]) {
        map[fromMember.id].paidOut = Math.round((map[fromMember.id].paidOut + cs.amount) * 100) / 100;
      }
      if (toMember && map[toMember.id]) {
        map[toMember.id].received = Math.round((map[toMember.id].received + cs.amount) * 100) / 100;
      }
    });
    return map;
  }, [membersList, settlementsList]);

  const pendingTransfers = useMemo(() => {
    const debtors = membersList
      .filter((m) => m.netBalance < -0.009)
      .map((m) => ({ id: m.id, name: m.name, amount: Math.abs(m.netBalance) }))
      .sort((a, b) => b.amount - a.amount);

    const creditors = membersList
      .filter((m) => m.netBalance > 0.009)
      .map((m) => ({ id: m.id, name: m.name, upiId: m.upiId, amount: m.netBalance }))
      .sort((a, b) => b.amount - a.amount);

    const list: Array<{
      id: string;
      fromId: string;
      fromName: string;
      toId: string;
      toName: string;
      toUpi?: string;
      amount: number;
    }> = [];

    let i = 0;
    let j = 0;
    while (i < debtors.length && j < creditors.length) {
      const pay = Math.min(debtors[i].amount, creditors[j].amount);
      if (pay > 0.009) {
        const fromId = debtors[i].id;
        const toId = creditors[j].id;
        if (!currentUserMemberId || fromId === currentUserMemberId || toId === currentUserMemberId) {
          list.push({
            id: `${fromId}_${toId}`,
            fromId,
            fromName: debtors[i].name,
            toId,
            toName: creditors[j].name,
            toUpi: creditors[j].upiId,
            amount: Math.round(pay * 100) / 100,
          });
        }
      }
      debtors[i].amount -= pay;
      creditors[j].amount -= pay;
      if (debtors[i].amount < 0.01) i++;
      if (creditors[j].amount < 0.01) j++;
    }
    return list;
  }, [membersList, currentUserMemberId]);

  const filteredExpenses = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const sevenDaysAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const fromBound = customFromDate ? new Date(`${customFromDate}T00:00:00`) : null;
    const toBound = customToDate ? new Date(`${customToDate}T23:59:59`) : null;

    const list = expensesList.filter((exp) => {
      const matchesStatus =
        expenseFilter === "ALL" ||
        (expenseFilter === "COMPLETED" && exp.isSettled) ||
        (expenseFilter === "PENDING" && !exp.isSettled);
      const matchesPayer =
        paidByFilter === "ALL" ||
        exp.paidById === paidByFilter ||
        exp.payers.some((p) => p.memberId === paidByFilter);
      const matchesSplit = splitTypeFilter === "ALL" || exp.splitType === splitTypeFilter;

      let matchesDate = true;
      if (dateFilter !== "ALL") {
        const expDate = parseExpenseDate(exp.date);
        if (!expDate) matchesDate = false;
        else if (dateFilter === "TODAY") matchesDate = expDate.getTime() === todayStart.getTime();
        else if (dateFilter === "LAST_7_DAYS") matchesDate = expDate >= sevenDaysAgo && expDate <= todayStart;
        else if (dateFilter === "THIS_MONTH") matchesDate = expDate >= monthStart && expDate <= todayStart;
        else if (dateFilter === "CUSTOM") {
          if (fromBound && expDate < fromBound) matchesDate = false;
          if (toBound && expDate > toBound) matchesDate = false;
        }
      }

      const q = searchExpense.trim().toLowerCase();
      const matchesQuery =
        !q ||
        exp.title.toLowerCase().includes(q) ||
        exp.category.toLowerCase().includes(q) ||
        exp.paidByName.toLowerCase().includes(q) ||
        (exp.notes && exp.notes.toLowerCase().includes(q));

      return matchesStatus && matchesPayer && matchesSplit && matchesDate && matchesQuery;
    });

    return [...list].sort((a, b) => {
      if (expenseSort === "AMOUNT_DESC") return b.totalAmount - a.totalAmount;
      if (expenseSort === "AMOUNT_ASC") return a.totalAmount - b.totalAmount;
      if (expenseSort === "MY_SHARE_DESC") return (b.yourShare || 0) - (a.yourShare || 0);
      // Default: latest datetime first
      return (b.timestamp ?? 0) - (a.timestamp ?? 0);
    });
  }, [
    expensesList,
    expenseFilter,
    paidByFilter,
    splitTypeFilter,
    dateFilter,
    customFromDate,
    customToDate,
    expenseSort,
    searchExpense,
  ]);

  async function handleToggleSimplifyDebts() {
    if (!group) return;
    const nextSimplify = !group.simplifyDebts;
    setGroup((prev) => (prev ? { ...prev, simplifyDebts: nextSimplify } : prev));
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/groups/${group.id}`, {
        method: "PATCH",
        headers: getAuthHeaders(),
        body: JSON.stringify({ simplifyDebts: nextSimplify }),
      });
      if (!res.ok) await fetchGroupDetail(false);
    } catch {
      await fetchGroupDetail(false);
    }
  }

  async function applySettlement(params: {
    fromId: string;
    fromName: string;
    toId: string;
    toName: string;
    amount: number;
    method?: string;
    referenceId?: string;
  }): Promise<boolean> {
    if (!group) return false;
    setSettlementError(null);
    const cleanAmount = Math.round(params.amount * 100) / 100;
    if (cleanAmount <= 0) {
      setSettlementError("Settlement amount must be greater than ₹0.");
      return false;
    }

    const previousSnapshot = group;
    const settledTimestamp = Date.now();
    const optimisticId = `optimistic_cs_${settledTimestamp}`;
    const methodLabel = params.method || "UPI";

    setGroup((curr) => {
      if (!curr) return curr;
      const updatedMembers = curr.members.map((m) => {
        if (m.id === params.fromId) {
          return { ...m, netBalance: Math.round((m.netBalance + cleanAmount) * 100) / 100 };
        }
        if (m.id === params.toId) {
          return { ...m, netBalance: Math.round((m.netBalance - cleanAmount) * 100) / 100 };
        }
        return m;
      });
      const debtorAfter = updatedMembers.find((m) => m.id === params.fromId);
      const remainingAfter = debtorAfter
        ? Math.max(0, Math.round(Math.abs(Math.min(0, debtorAfter.netBalance)) * 100) / 100)
        : 0;

      const newSettlement: CompletedSettlementItem = {
        id: optimisticId,
        fromId: params.fromId,
        from: params.fromName,
        toId: params.toId,
        to: params.toName,
        amount: cleanAmount,
        remainingAfter,
        method: methodLabel,
        referenceId: params.referenceId,
        completedAt: "Just now",
      };

      return {
        ...curr,
        members: updatedMembers,
        completedSettlements: [newSettlement, ...curr.completedSettlements],
      };
    });

    setNowMs(settledTimestamp);
    setAlertBanner(null);

    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/groups/${group.id}/settlements`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          fromMemberId: params.fromId,
          toMemberId: params.toId,
          amount: cleanAmount,
          paymentMethod: methodLabel,
          referenceId: params.referenceId || undefined,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.message || "Failed to record settlement.");
      window.dispatchEvent(new Event("splitmate:notifications-refresh"));
      void fetchGroupDetail(false).catch(() => {});
      return true;
    } catch (err) {
      setGroup(previousSnapshot);
      setSettlementError(err instanceof Error ? err.message : "Failed to record settlement.");
      return false;
    }
  }

  async function handleToggleExpenseSettled(expense: GroupExpenseItem) {
    if (!group) return;
    const currentNow = Date.now();
    setNowMs(currentNow);

    if (expense.isSettled && expense.settledAt && currentNow - expense.settledAt >= REOPEN_WINDOW_MS) {
      setAlertBanner({
        type: "error",
        text: `Reopen window expired: "${expense.title}" was settled over 24 hours ago and is locked.`,
      });
      return;
    }

    const previousSnapshot = group;
    const markingSettled = !expense.isSettled;
    const paidByMe = expense.payers.reduce(
      (sum, p) => sum + (p.memberId === currentUserMemberId ? p.amount : 0),
      0
    );
    const netDiff = paidByMe - expense.yourShare;

    setGroup((curr) =>
      curr
        ? {
            ...curr,
            expenses: curr.expenses.map((item) =>
              item.id === expense.id
                ? { ...item, isSettled: markingSettled, settledAt: markingSettled ? currentNow : undefined }
                : item
            ),
          }
        : curr
    );

    if (markingSettled) {
      setAlertBanner(null);
      triggerSuccessAnimation(
        {
          headline: netDiff > 0.009 ? "Marked as Received!" : "Marked as Paid!",
          amountLabel: formatINR(Math.abs(netDiff) > 0.009 ? Math.abs(netDiff) : expense.yourShare, currencyCode),
          subtext: `"${expense.title}" • Reopen available for 24h`,
        },
        expense.id
      );
    }

    try {
      const res = await fetch(
        `${API_BASE_URL}/api/v1/groups/${group.id}/expenses/${expense.id}`,
        {
          method: "PATCH",
          headers: getAuthHeaders(),
          body: JSON.stringify({
            isSettled: markingSettled,
            settledAt: markingSettled ? currentNow : null,
          }),
        }
      );
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.message || "Failed to update transaction status.");
      window.dispatchEvent(new Event("splitmate:expenses-updated"));
    } catch (err) {
      setGroup(previousSnapshot);
      setCelebrationToast(null);
      setAlertBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to update transaction status.",
      });
    }
  }

  const [deletingExpenseId, setDeletingExpenseId] = useState<string | null>(null);

  async function handleDeleteExpense(exp: GroupExpenseItem) {
    if (!group || deletingExpenseId) return;
    const confirmed = window.confirm(`Delete "${exp.title}" (${formatINR(exp.totalAmount, currencyCode)})?`);
    if (!confirmed) return;

    setDeletingExpenseId(exp.id);
    setAlertBanner(null);
    try {
      const res = await fetch(
        `${API_BASE_URL}/api/v1/groups/${encodeURIComponent(group.id)}/expenses/${encodeURIComponent(exp.id)}`,
        {
          method: "DELETE",
          headers: getAuthHeaders(),
        },
      );
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.message || "Failed to delete expense.");

      setAlertBanner({ type: "success", text: `Deleted "${exp.title}".` });
      window.dispatchEvent(new Event("splitmate:expenses-updated"));
      window.dispatchEvent(new Event("splitmate:notifications-refresh"));
      await fetchGroupDetail(false);
    } catch (err) {
      setAlertBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to delete expense.",
      });
    } finally {
      setDeletingExpenseId(null);
    }
  }

  async function handleInlineAddMember(e: React.FormEvent) {
    e.preventDefault();
    if (!group || addingMember) return;
    const cleanEmail = newMemberEmail.trim().toLowerCase();
    if (!cleanEmail) {
      setMemberActionError("Enter the email address of a registered SplitMate user.");
      return;
    }

    setAddingMember(true);
    setMemberActionError(null);
    setMemberActionSuccess(null);
    try {
      const res = await fetch(
        `${API_BASE_URL}/api/v1/groups/${encodeURIComponent(group.id)}/members`,
        {
          method: "POST",
          headers: getAuthHeaders(),
          body: JSON.stringify({ email: cleanEmail }),
        },
      );
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          payload.message || `Unable to add ${cleanEmail}. Ask them to register first.`,
        );
      }

      setNewMemberEmail("");
      await fetchGroupDetail(false);
      window.dispatchEvent(new Event("splitmate:expenses-updated"));
      setMemberActionSuccess(`${payload.data?.name || cleanEmail} added to ${group.name}.`);
    } catch (err) {
      setMemberActionError(
        err instanceof Error
          ? err.message
          : "User must be registered on SplitMate before joining a group.",
      );
    } finally {
      setAddingMember(false);
    }
  }

  async function handleInlineRemoveMember(member: GroupMemberItem) {
    if (!group || removingMemberId) return;
    setRemovingMemberId(member.id);
    setMemberActionError(null);
    setMemberActionSuccess(null);
    try {
      const res = await fetch(
        `${API_BASE_URL}/api/v1/groups/${encodeURIComponent(group.id)}/members/${encodeURIComponent(member.id)}`,
        {
          method: "DELETE",
          headers: getAuthHeaders(),
        },
      );
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload.message || "Could not remove this member.");
      }

      await fetchGroupDetail(false);
      window.dispatchEvent(new Event("splitmate:expenses-updated"));
      setMemberActionSuccess(`${member.name} removed from the group.`);
    } catch (err) {
      setMemberActionError(err instanceof Error ? err.message : "Could not remove this member.");
    } finally {
      setRemovingMemberId(null);
    }
  }

  async function handleLeaveGroup() {
    if (!group) return;
    if (Math.abs(myNetBalance) > 0.01) {
      setAlertBanner({
        type: "error",
        text: `You cannot leave "${group.name}" with an unsettled balance (${formatINR(myNetBalance, currencyCode)}).`,
      });
      return;
    }

    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/groups/${group.id}`, {
        method: "DELETE",
        headers: getAuthHeaders(),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.message || "Failed to leave group.");
      navigate("/group");
    } catch (err) {
      setAlertBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to leave group.",
      });
    }
  }

  async function handleGenerateShareToken() {
    if (!group) return;
    setGeneratingToken(true);
    try {
      const response = await fetch(
        `${API_BASE_URL}/api/v1/groups/${encodeURIComponent(group.id)}/share-token`,
        {
          method: "POST",
          headers: getAuthHeaders(),
          body: JSON.stringify({ ttlHours: 24 }),
        }
      );
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || "Failed to generate share link.");
      setShareToken(payload.data.token);
      setShareModalOpen(true);
    } catch (err) {
      setAlertBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to generate share link.",
      });
    } finally {
      setGeneratingToken(false);
    }
  }

  if (loading) {
    return (
      <AppLayout title="Group Details" subtitle="Loading group data...">
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white p-10 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-700 dark:text-zinc-200">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-700 dark:text-indigo-400" />
            <span>Loading group details...</span>
          </div>
        </div>
      </AppLayout>
    );
  }

  if (loadError || !group) {
    return (
      <AppLayout title="Group Details" subtitle="Unable to load group">
        <div className="rounded-2xl border border-rose-300 bg-rose-50 p-6 text-center dark:border-rose-800 dark:bg-rose-950/50">
          <AlertCircle className="mx-auto h-8 w-8 text-rose-600 dark:text-rose-400" />
          <h2 className="mt-2 font-display text-base font-bold text-rose-900 dark:text-rose-200">
            {loadError || "Group not found"}
          </h2>
          <div className="mt-4 flex items-center justify-center gap-3">
            <Link
              to="/group"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-4 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-700 dark:bg-zinc-900 dark:text-rose-300"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Groups
            </Link>
            <button
              type="button"
              onClick={() => void fetchGroupDetail()}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-rose-600 px-4 text-xs font-bold text-white hover:bg-rose-700 cursor-pointer"
            >
              Retry
            </button>
          </div>
        </div>
      </AppLayout>
    );
  }

  const totalActivityCount = expensesList.length + settlementsList.length;

  return (
    <AppLayout
      title={group.name}
      subtitle={group.description}
      hideMobileHeader
      headerActions={
        <div className="flex items-center gap-1.5 sm:gap-2">
          <Link
            to="/group"
            aria-label="All groups"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-800 transition hover:bg-slate-100 sm:px-3 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">All Groups</span>
          </Link>
          <Link
            to={`/groups/${group.id}/analytics`}
            state={{ group }}
            aria-label="Group charts and insights"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-200 bg-[#e6f7f1] px-2.5 text-xs font-bold text-[#0f2924] transition hover:brightness-95 sm:px-3 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
          >
            <BarChart3 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Charts</span>
          </Link>
          <button
            type="button"
            onClick={handleGenerateShareToken}
            disabled={generatingToken}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-800 transition hover:bg-slate-100 sm:px-3 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 cursor-pointer disabled:opacity-50"
            aria-label="Share group"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Share</span>
          </button>
          <Link
            to={`/expenses?groupId=${group.id}`}
            aria-label="Add expense"
            className="hidden h-9 items-center gap-1.5 rounded-xl bg-[#0f2924] dark:bg-emerald-500 dark:text-zinc-950 px-3.5 text-xs font-bold text-white shadow-xs transition hover:brightness-110 sm:inline-flex"
          >
            <Plus className="h-4 w-4" />
            <span>Add Expense</span>
          </Link>
        </div>
      }
    >
      <style>{`
        @keyframes settlePopIn {
          0% { opacity: 0; transform: translateY(-16px) scale(0.94); }
          70% { opacity: 1; transform: translateY(2px) scale(1.015); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes shrinkToastProgress { from { width: 100%; } to { width: 0%; } }
        @keyframes settledCardFlash {
          0% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.45); }
          40% { box-shadow: 0 0 0 8px rgba(16, 185, 129, 0.16); }
          100% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0); }
        }
        .animate-settle-toast { animation: settlePopIn 0.35s cubic-bezier(0.22, 1, 0.36, 1) forwards; }
        .animate-toast-progress { animation: shrinkToastProgress 3s linear forwards; }
        .animate-settled-flash { animation: settledCardFlash 2.1s ease-out forwards; }
      `}</style>

      {celebrationToast && (
        <div
          key={celebrationToast.id}
          role="status"
          aria-live="polite"
          className="animate-settle-toast fixed top-16 right-3 left-3 z-50 mx-auto w-auto max-w-sm overflow-hidden rounded-2xl border border-emerald-400 bg-white shadow-2xl sm:top-20 sm:right-6 sm:left-auto dark:border-emerald-500 dark:bg-zinc-900"
        >
          <div className="flex items-center gap-3 p-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0f2924] dark:bg-emerald-500 dark:text-zinc-950 text-white">
              <Check className="h-5 w-5 stroke-[3]" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="font-display text-sm font-extrabold text-[#0f2924] dark:text-emerald-300">
                  {celebrationToast.headline}
                </p>
                {celebrationToast.amountLabel && (
                  <span className="rounded-lg bg-[#e6f7f1] px-2 py-0.5 text-xs font-extrabold text-[#0f2924] tabular-nums dark:bg-emerald-950 dark:text-emerald-200">
                    {celebrationToast.amountLabel}
                  </span>
                )}
              </div>
              <p className="mt-0.5 truncate text-xs text-slate-700 dark:text-zinc-200">
                {celebrationToast.subtext}
              </p>
            </div>
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => setCelebrationToast(null)}
              className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:text-zinc-400 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="h-1 w-full bg-[#e6f7f1] dark:bg-emerald-950">
            <div className="animate-toast-progress h-full bg-[#0f2924] dark:bg-emerald-400" />
          </div>
        </div>
      )}

      <div className="space-y-3.5 sm:space-y-5 pb-20 sm:pb-6">
        {syncError && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{syncError}</span>
          </div>
        )}

        {alertBanner && (
          <div
            className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
              alertBanner.type === "error"
                ? "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-700 dark:bg-rose-950/60 dark:text-rose-200"
                : "border-emerald-300 bg-[#e6f7f1] text-[#0f2924] dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200"
            }`}
          >
            <div className="flex items-center gap-2">
              {alertBanner.type === "error" ? (
                <AlertCircle className="h-4 w-4 shrink-0" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              )}
              <span>{alertBanner.text}</span>
            </div>
            <button onClick={() => setAlertBanner(null)} className="opacity-80 hover:opacity-100 cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* CLEAN EDITORIAL GROUP HEADER (MATCHING REFERENCE) */}
        <section className="space-y-3">
          {/* MOBILE INTEGRATED TOP BAR (HIDDEN ON DESKTOP) */}
          <div className="flex items-center justify-between gap-2 lg:hidden">
            <div className="flex min-w-0 items-center gap-2">
              <Link
                to="/group"
                aria-label="Back to groups"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200/80 bg-white text-[#0f2924] shadow-2xs transition hover:bg-slate-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
              >
                <ArrowLeft className="h-4 w-4" />
              </Link>
              <div className="min-w-0">
                <h2 className="truncate font-display text-lg font-extrabold tracking-tight text-[#0f2924] dark:text-white">
                  {group.name}
                </h2>
                <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                  {membersList.length} {membersList.length === 1 ? "person" : "people"} ·{" "}
                  {group.type === "CUSTOM" && group.customTypeLabel ? group.customTypeLabel : group.type}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <span className="rounded-full bg-[#0f2924] px-2.5 py-1 text-[11px] font-bold text-white dark:bg-emerald-500/20 dark:text-emerald-300">
                {currencyCode}
              </span>
              <Link
                to={`/groups/${group.id}/analytics`}
                state={{ group }}
                aria-label="Group charts and insights"
                className="flex h-8.5 w-8.5 items-center justify-center rounded-full border border-emerald-200/80 bg-[#e6f7f1] text-[#0f2924] shadow-2xs transition hover:brightness-95 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
              >
                <BarChart3 className="h-3.5 w-3.5" />
              </Link>
              <button
                type="button"
                onClick={handleGenerateShareToken}
                disabled={generatingToken}
                aria-label="Share group"
                className="flex h-8.5 w-8.5 items-center justify-center rounded-full border border-slate-200/80 bg-white text-[#0f2924] shadow-2xs transition hover:bg-slate-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 cursor-pointer disabled:opacity-50"
              >
                <Share2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle dark mode"
                className="flex h-8.5 w-8.5 items-center justify-center rounded-full border border-slate-200/80 bg-white text-[#0f2924] shadow-2xs transition hover:bg-slate-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 cursor-pointer"
              >
                {darkMode ? <Sun className="h-3.5 w-3.5 text-amber-400" /> : <Moon className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          {/* UNIFIED HERO SPENDING + ACTION BAR CARD */}
          <div className="animate-receipt-drop overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            {/* TOP DARK FOREST HERO */}
            <div className="bg-[#1c3238] px-4 pt-4 pb-3.5 text-white sm:px-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-200/80">
                    Total Expenses
                  </p>
                  <p className="mt-0.5 font-display text-3xl font-extrabold tracking-tight tabular-nums text-white sm:text-4xl">
                    {formatINR(totalGroupSpend, currencyCode)}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {pendingTransfers.filter((t) => !currentUserMemberId || t.fromId === currentUserMemberId || t.toId === currentUserMemberId).length > 0 && (
                    <button
                      type="button"
                      onClick={() => setMobileTab("SETTLE")}
                      className="inline-flex h-8 items-center gap-1 rounded-full bg-emerald-400/20 px-2.5 text-[11px] font-bold text-emerald-200 transition hover:bg-emerald-400/30 lg:hidden cursor-pointer"
                    >
                      <Scale className="h-3 w-3" />
                      <span>{pendingTransfers.filter((t) => !currentUserMemberId || t.fromId === currentUserMemberId || t.toId === currentUserMemberId).length} to settle</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const headers = ["Type", "Date", "Title/Parties", "Category", "Amount", "Status"];
                      const expRows = expensesList.map((e) => [
                        "Expense",
                        e.date || "",
                        `"${(e.title || "").replace(/"/g, '""')}"`,
                        e.category || "Other",
                        String(e.totalAmount),
                        e.isSettled ? "Settled" : "Unsettled",
                      ]);
                      const setRows = settlementsList.map((s) => [
                        "Settlement",
                        s.completedAt || "",
                        `"${s.from} -> ${s.to}"`,
                        s.method || "UPI",
                        String(s.amount),
                        "Settled",
                      ]);
                      const csv = [headers, ...expRows, ...setRows].map((r) => r.join(",")).join("\n");
                      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = `${group.name.replace(/[^a-z0-9]/gi, "_")}_statement.csv`;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    title="Export Group Statement CSV"
                    className="inline-flex h-8 items-center gap-1 rounded-full bg-white/10 px-3 text-[11px] font-bold text-emerald-100 transition hover:bg-white/20 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>CSV</span>
                  </button>
                </div>
              </div>

              {/* INTEGRATED BUDGET PROGRESS BAR (IF SET) */}
              {group.budget && group.budget > 0 && (
                <div className="mt-3 rounded-2xl bg-white/10 px-3 py-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-100">
                      <Wallet className="h-3.5 w-3.5 text-emerald-300" />
                      Budget {formatINR(group.budget, currencyCode)}
                    </span>
                    <span
                      className={`font-extrabold tabular-nums ${
                        totalGroupSpend > group.budget ? "text-rose-300" : "text-emerald-300"
                      }`}
                    >
                      {totalGroupSpend > group.budget
                        ? `Over by ${formatINR(totalGroupSpend - group.budget, currencyCode)}`
                        : `${formatINR(group.budget - totalGroupSpend, currencyCode)} left`}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                    <div
                      className={`animate-bar-grow h-full rounded-full ${
                        totalGroupSpend > group.budget ? "bg-rose-400" : "bg-emerald-400"
                      }`}
                      style={{ width: `${Math.min(100, Math.round((totalGroupSpend / group.budget) * 100))}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* 3-COLUMN SHARE & BILL METRICS */}
            <div className="grid grid-cols-3 divide-x divide-slate-100 border-b border-slate-100 bg-[#fffdf9] dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="px-3 py-2.5 sm:px-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700/80 dark:text-emerald-400/80">
                  Your Share
                </p>
                <p className="mt-0.5 truncate font-display text-sm font-extrabold tabular-nums text-[#0f2924] sm:text-base dark:text-white">
                  {formatINR(myPersonalGroupSpend, currencyCode)}
                </p>
              </div>
              <div className="px-3 py-2.5 sm:px-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  Others
                </p>
                <p className="mt-0.5 truncate font-display text-sm font-extrabold tabular-nums text-[#0f2924] sm:text-base dark:text-white">
                  {formatINR(Math.max(0, totalGroupSpend - myPersonalGroupSpend), currencyCode)}
                </p>
              </div>
              <div className="px-3 py-2.5 sm:px-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-orange-700/80 dark:text-orange-400/80">
                  {expensesList.length} {expensesList.length === 1 ? "Bill" : "Bills"} Avg
                </p>
                <p className="mt-0.5 truncate font-display text-sm font-extrabold tabular-nums text-[#0f2924] sm:text-base dark:text-white">
                  {formatINR(totalGroupSpend / Math.max(1, expensesList.length), currencyCode)}
                </p>
              </div>
            </div>

            {/* INTEGRATED MEMBER BALANCES INSIDE THE SAME TOP BOX */}
            {membersList.some((m) => Math.abs(m.netBalance) > 0.009) && (
              <div className="border-t border-slate-100 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
                <button
                  type="button"
                  onClick={() => setBalancesExpanded((prev) => !prev)}
                  className="flex w-full items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                    <span>Member Balances</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform ${
                        balancesExpanded ? "rotate-180" : ""
                      }`}
                    />
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-extrabold tabular-nums sm:text-[13px] ${
                      myNetBalance > 0.009
                        ? "bg-[#e6f7f1] text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                        : myNetBalance < -0.009
                          ? "bg-orange-50 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300"
                          : "bg-slate-100 text-slate-600 dark:bg-zinc-800 dark:text-zinc-300"
                    }`}
                  >
                    Total:{" "}
                    {myNetBalance > 0.009
                      ? `+${formatINR(myNetBalance, currencyCode)}`
                      : myNetBalance < -0.009
                        ? `-${formatINR(Math.abs(myNetBalance), currencyCode)}`
                        : formatINR(0, currencyCode)}
                  </span>
                </button>
                {balancesExpanded && (
                <div className="mt-1.5 divide-y divide-slate-100 dark:divide-zinc-800">
                  {membersList.map((m) => {
                    const isReceiver = m.netBalance > 0.009;
                    const isGiver = m.netBalance < -0.009;
                    const label = m.isCurrentUser ? `${m.name} (You)` : m.name;
                    const statusText = isReceiver
                      ? `Will receive ${formatINR(m.netBalance, currencyCode)}`
                      : isGiver
                        ? `Needs to give ${formatINR(Math.abs(m.netBalance), currencyCode)}`
                        : "Settled up";
                    return (
                      <div key={m.id} className="flex flex-nowrap items-center justify-between gap-2 py-2 text-[13px]">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#e6f7f1] font-display text-[11px] font-extrabold text-[#0f2924] dark:bg-emerald-950/70 dark:text-emerald-300">
                            {m.name.charAt(0).toUpperCase()}
                          </span>
                          <span className="truncate font-semibold text-slate-800 dark:text-zinc-200">
                            {label}
                          </span>
                        </div>
                        <span
                          className={`shrink-0 whitespace-nowrap font-bold tabular-nums ${
                            isReceiver
                              ? "text-emerald-600 dark:text-emerald-400"
                              : isGiver
                                ? "text-orange-600 dark:text-orange-400"
                                : "text-slate-500 dark:text-zinc-400"
                          }`}
                        >
                          {statusText}
                        </span>
                      </div>
                    );
                  })}
                </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* HORIZONTAL ACTION PILLS (NO SCROLLBAR) */}
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileTab("EXPENSES")}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-bold transition cursor-pointer ${
              mobileTab === "EXPENSES"
                ? "border-[#0f2924] bg-[#0f2924] text-white shadow-2xs dark:border-emerald-500 dark:bg-emerald-500 dark:text-zinc-950"
                : "border-slate-200 bg-white text-[#0f2924] dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
            }`}
          >
            <Receipt className="h-3.5 w-3.5" />
            <span>Expenses ({totalActivityCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileTab("SETTLE")}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-bold transition cursor-pointer ${
              mobileTab === "SETTLE"
                ? "border-[#0f2924] bg-[#0f2924] text-white shadow-2xs dark:border-emerald-500 dark:bg-emerald-500 dark:text-zinc-950"
                : "border-slate-200 bg-white text-[#0f2924] dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
            }`}
          >
            <Scale className="h-3.5 w-3.5" />
            <span>Settle up ({pendingTransfers.filter((t) => !currentUserMemberId || t.fromId === currentUserMemberId || t.toId === currentUserMemberId).length})</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileTab("MEMBERS")}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-bold transition cursor-pointer ${
              mobileTab === "MEMBERS"
                ? "border-[#0f2924] bg-[#0f2924] text-white shadow-2xs dark:border-emerald-500 dark:bg-emerald-500 dark:text-zinc-950"
                : "border-slate-200 bg-white text-[#0f2924] dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>Members ({membersList.length})</span>
          </button>
          <Link
            to={`/groups/${group.id}/analytics`}
            state={{ group }}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-200 bg-[#e6f7f1] px-4 py-1.5 text-xs font-bold text-[#0f2924] dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
          >
            <BarChart3 className="h-3.5 w-3.5" />
            <span>Charts</span>
          </Link>
          <Link
            to={`/expenses?groupId=${group.id}`}
            className="shrink-0 rounded-full border border-emerald-200 bg-[#e6f7f1] px-4 py-1.5 text-xs font-bold text-[#0f2924] dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
          >
            + Add expense
          </Link>
        </div>

        {/* 12-COLUMN WORKSPACE */}
        <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12 lg:gap-4">
          <GroupBillsSection
            groupId={group.id}
            mobileTab={mobileTab}
            currencyCode={currencyCode}
            currentUserMemberId={currentUserMemberId}
            expensesList={expensesList}
            filteredExpenses={filteredExpenses}
            settlementsList={settlementsList}
            deletedExpenses={group.deletedExpenses}
            expenseFilter={expenseFilter}
            expenseSort={expenseSort}
            searchExpense={searchExpense}
            activeFilterCount={activeFilterCount}
            nowMs={nowMs}
            reopenWindowMs={REOPEN_WINDOW_MS}
            recentlySettledIds={recentlySettledIds}
            formatINR={formatINR}
            onSearchChange={setSearchExpense}
            onOpenFilterModal={openFilterModal}
            onResetFilters={resetAllFilters}
            onEditExpense={(exp) =>
              navigate(
                `/expenses?groupId=${encodeURIComponent(group.id)}&editExpenseId=${encodeURIComponent(exp.id)}`,
                { state: { editExpense: exp } },
              )
            }
            onDeleteExpense={handleDeleteExpense}
            deletingExpenseId={deletingExpenseId}
            onToggleExpenseSettled={handleToggleExpenseSettled}
          />

          {/* RIGHT 5 COLS: SETTLEMENT + MEMBERS */}
          <div className="space-y-4 lg:col-span-5">
            <GroupSettlementSection
              mobileTab={mobileTab}
              currencyCode={currencyCode}
              currentUserMemberId={currentUserMemberId}
              membersList={membersList}
              pendingTransfers={pendingTransfers}
              formatINR={formatINR}
              errorText={settlementError}
              onCloseMobile={() => {
                setSettlementError(null);
                setMobileTab("EXPENSES");
              }}
              onError={(text) => setSettlementError(text || null)}
              onApplySettlement={applySettlement}
            />

            {/* MEMBERS (FULL-SCREEN MOBILE PORTAL LIKE SETTLE UP, INLINE ON DESKTOP) */}
            {(() => {
              const isMobileMembersOpen =
                mobileTab === "MEMBERS" &&
                typeof document !== "undefined" &&
                window.innerWidth < 1024;
              const settledCount = membersList.filter((m) => Math.abs(m.netBalance) < 0.01).length;
              const activeDuesCount = membersList.length - settledCount;
              const qMember = memberSearch.trim().toLowerCase();
              const visibleMembers = qMember
                ? membersList.filter(
                    (m) =>
                      m.name.toLowerCase().includes(qMember) ||
                      (m.email && m.email.toLowerCase().includes(qMember)),
                  )
                : membersList;

              const membersNode = (
                <div
                  className={`${
                    mobileTab === "MEMBERS"
                      ? "fixed inset-0 z-[90] flex h-dvh w-full flex-col overflow-hidden bg-[#e6f7f1] p-4 dark:bg-zinc-950 lg:static lg:z-auto lg:block lg:h-auto lg:bg-transparent lg:p-0 lg:dark:bg-transparent"
                      : "hidden lg:block"
                  } space-y-3`}
                >
                  {/* MOBILE FULL-SCREEN HEADER */}
                  <div className="flex shrink-0 items-center justify-between gap-2 pb-1 lg:hidden">
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => setMobileTab("EXPENSES")}
                        aria-label="Back to group"
                        className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200/80 bg-white text-[#0f2924] shadow-2xs transition hover:bg-slate-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 cursor-pointer"
                      >
                        <ArrowLeft className="h-4 w-4" />
                      </button>
                      <div>
                        <h2 className="font-display text-lg font-extrabold text-[#0f2924] dark:text-white">
                          Members ({membersList.length})
                        </h2>
                        <p className="text-[11px] font-medium text-slate-600 dark:text-zinc-400">
                          {group.name}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleGenerateShareToken}
                      disabled={generatingToken}
                      className="inline-flex h-8.5 shrink-0 items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-3 text-xs font-bold text-[#0f2924] shadow-2xs transition hover:bg-slate-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 cursor-pointer"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      <span>Invite</span>
                    </button>
                  </div>

                  <div className="flex-1 space-y-3 overflow-y-auto pb-4 lg:overflow-visible lg:pb-0">
                    {/* 3-TILE MEMBER OVERVIEW STRIP */}
                    <div className="grid grid-cols-3 gap-2">
                      <div className="rounded-2xl bg-white p-3 shadow-2xs dark:bg-zinc-900">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                          Total
                        </p>
                        <p className="mt-0.5 font-display text-lg font-extrabold text-[#0f2924] tabular-nums dark:text-white">
                          {membersList.length}
                        </p>
                      </div>
                      <div className="rounded-2xl bg-white p-3 shadow-2xs dark:bg-zinc-900">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700/80 dark:text-emerald-400/80">
                          Settled
                        </p>
                        <p className="mt-0.5 font-display text-lg font-extrabold text-emerald-600 tabular-nums dark:text-emerald-400">
                          {settledCount}
                        </p>
                      </div>
                      <div className="rounded-2xl bg-white p-3 shadow-2xs dark:bg-zinc-900">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-orange-700/80 dark:text-orange-400/80">
                          Unsettled
                        </p>
                        <p className="mt-0.5 font-display text-lg font-extrabold text-orange-600 tabular-nums dark:text-orange-400">
                          {activeDuesCount}
                        </p>
                      </div>
                    </div>

                    {/* ADD REGISTERED MEMBER CARD */}
                    {isGroupCreator && (
                      <div className="rounded-3xl border border-emerald-200/70 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
                        <div className="flex items-center gap-2">
                          <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#e6f7f1] text-[#0f2924] dark:bg-emerald-950/60 dark:text-emerald-300">
                            <UserPlus className="h-3.5 w-3.5" />
                          </span>
                          <div>
                            <h3 className="font-display text-sm font-bold text-[#0f2924] dark:text-white">
                              Add Group Member
                            </h3>
                            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                              Person must already have a SplitMate account
                            </p>
                          </div>
                        </div>

                        <form onSubmit={handleInlineAddMember} className="mt-3 flex items-center gap-2">
                          <div className="relative flex-1">
                            <Mail className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                            <input
                              type="email"
                              required
                              placeholder="friend@example.com"
                              value={newMemberEmail}
                              onChange={(e) => {
                                setNewMemberEmail(e.target.value);
                                if (memberActionError) setMemberActionError(null);
                              }}
                              className="h-10 w-full rounded-2xl border border-slate-200 bg-[#f8f7f4] pr-3 pl-8.5 text-xs font-medium text-[#0f2924] placeholder:text-slate-400 outline-none focus:border-[#0f2924] focus:bg-white dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                            />
                          </div>
                          <button
                            type="submit"
                            disabled={addingMember || !newMemberEmail.trim()}
                            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-2xl bg-[#0f2924] px-4 text-xs font-bold text-white shadow-2xs transition hover:brightness-110 disabled:opacity-50 dark:bg-emerald-500 dark:text-zinc-950 cursor-pointer"
                          >
                            {addingMember ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Plus className="h-3.5 w-3.5" />
                            )}
                            <span>{addingMember ? "Adding" : "Add"}</span>
                          </button>
                        </form>

                        {memberActionError && (
                          <div
                            role="alert"
                            className="mt-2.5 flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300"
                          >
                            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>{memberActionError}</span>
                          </div>
                        )}

                        {memberActionSuccess && (
                          <div
                            role="status"
                            className="mt-2.5 flex items-center gap-2 rounded-2xl border border-emerald-200 bg-[#e6f7f1] px-3 py-2 text-xs font-semibold text-[#0f2924] dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                            <span>{memberActionSuccess}</span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* MEMBERS LIST CARD */}
                    <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-2xs sm:p-5 dark:border-zinc-800 dark:bg-zinc-900">
                      <div className="hidden items-center justify-between gap-3 pb-3 lg:flex">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e6f7f1] text-[#0f2924] dark:bg-emerald-950/60 dark:text-emerald-300">
                            <Users className="h-4 w-4" />
                          </span>
                          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                            Members ({membersList.length})
                          </h2>
                        </div>
                        {isGroupCreator && (
                          <button
                            type="button"
                            onClick={() => setMembersModalOpen(true)}
                            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-[#0f2924] px-3.5 text-xs font-bold text-white shadow-2xs transition hover:brightness-110 dark:bg-emerald-500 dark:text-zinc-950 cursor-pointer"
                          >
                            <UserPlus className="h-3.5 w-3.5" />
                            <span>Manage</span>
                          </button>
                        )}
                      </div>

                      {membersList.length > 3 && (
                        <div className="relative mb-3">
                          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                          <input
                            type="text"
                            placeholder="Search members..."
                            value={memberSearch}
                            onChange={(e) => setMemberSearch(e.target.value)}
                            className="h-9 w-full rounded-xl border border-slate-200 bg-[#f8f7f4] pr-3 pl-8.5 text-xs font-medium text-[#0f2924] placeholder:text-slate-400 outline-none focus:border-[#0f2924] dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                          />
                        </div>
                      )}

                      <div className="divide-y divide-slate-100 dark:divide-zinc-800">
                        {visibleMembers.map((m) => {
                          const stats = memberSettlementStats[m.id] ?? { paidOut: 0, received: 0 };
                          const canRemove =
                            isGroupCreator &&
                            m.role !== "ADMIN" &&
                            !m.isCurrentUser &&
                            Math.abs(m.netBalance) < 0.01;
                          return (
                            <div key={m.id} className="flex items-center justify-between gap-2.5 py-3 first:pt-1 last:pb-1">
                              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#e6f7f1] font-display text-sm font-extrabold text-[#0f2924] dark:bg-emerald-950/70 dark:text-emerald-300">
                                  {m.name.charAt(0).toUpperCase()}
                                </span>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    <span className="truncate text-sm font-bold text-slate-900 dark:text-white">
                                      {m.isCurrentUser ? `${m.name} (You)` : m.name}
                                    </span>
                                    {m.role === "ADMIN" && (
                                      <span className="inline-flex items-center gap-0.5 rounded-full bg-[#e6f7f1] px-2 py-0.5 text-[10px] font-bold text-[#0f2924] dark:bg-emerald-950 dark:text-emerald-300">
                                        <Shield className="h-2.5 w-2.5" />
                                        Admin
                                      </span>
                                    )}
                                  </div>
                                  <div className="mt-0.5 flex items-center gap-1.5">
                                    <p className="truncate text-xs text-slate-500 dark:text-zinc-400">
                                      {m.email || "No email"}
                                    </p>
                                    {m.email && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          navigator.clipboard?.writeText(m.email);
                                          setCopiedMemberEmail(m.email);
                                          setTimeout(() => setCopiedMemberEmail(null), 1500);
                                        }}
                                        aria-label={`Copy ${m.name} email`}
                                        className="shrink-0 text-slate-400 hover:text-[#0f2924] dark:hover:text-emerald-300 cursor-pointer"
                                      >
                                        {copiedMemberEmail === m.email ? (
                                          <Check className="h-3 w-3 text-emerald-600" />
                                        ) : (
                                          <Copy className="h-3 w-3" />
                                        )}
                                      </button>
                                    )}
                                  </div>

                                  {(stats.paidOut > 0 || stats.received > 0) && (
                                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                                      {stats.paidOut > 0 && (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-[#e6f7f1] px-2 py-0.5 text-[11px] font-bold text-[#0f2924] tabular-nums dark:bg-emerald-950/60 dark:text-emerald-300">
                                          Paid {formatINR(stats.paidOut, currencyCode)}
                                        </span>
                                      )}
                                      {stats.received > 0 && (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 tabular-nums dark:bg-emerald-950/60 dark:text-emerald-300">
                                          Got {formatINR(stats.received, currencyCode)}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div className="flex shrink-0 items-center gap-2 text-right">
                                <span
                                  className={`whitespace-nowrap text-xs font-extrabold tabular-nums sm:text-sm ${
                                    m.netBalance > 0.009
                                      ? "text-emerald-600 dark:text-emerald-400"
                                      : m.netBalance < -0.009
                                        ? "text-orange-600 dark:text-orange-400"
                                        : "text-slate-500 dark:text-zinc-400"
                                  }`}
                                >
                                  {m.netBalance > 0.009
                                    ? `Will receive ${formatINR(m.netBalance, currencyCode)}`
                                    : m.netBalance < -0.009
                                      ? `Needs to give ${formatINR(Math.abs(m.netBalance), currencyCode)}`
                                      : "Settled up"}
                                </span>
                                {canRemove && (
                                  <button
                                    type="button"
                                    disabled={removingMemberId === m.id}
                                    onClick={() => void handleInlineRemoveMember(m)}
                                    aria-label={`Remove ${m.name}`}
                                    title="Remove settled member"
                                    className="flex h-7 w-7 items-center justify-center rounded-full text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 dark:hover:bg-rose-950/50 dark:hover:text-rose-400 cursor-pointer"
                                  >
                                    {removingMemberId === m.id ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <Trash2 className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={handleGenerateShareToken}
                        disabled={generatingToken}
                        className="inline-flex h-10 items-center gap-1.5 rounded-full border border-emerald-200 bg-white px-4 text-xs font-bold text-[#0f2924] shadow-2xs hover:bg-[#e6f7f1] dark:border-zinc-700 dark:bg-zinc-900 dark:text-emerald-300 cursor-pointer"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                        Share Group Link
                      </button>
                      <button
                        type="button"
                        onClick={handleLeaveGroup}
                        className="inline-flex h-10 items-center gap-1.5 rounded-full border border-rose-300 bg-rose-50 px-4 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300 dark:hover:bg-rose-950 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Leave Group
                      </button>
                    </div>
                  </div>
                </div>
              );

              return isMobileMembersOpen ? createPortal(membersNode, document.body) : membersNode;
            })()}
          </div>
        </div>
      </div>

      {/* FILTER & SORT MODAL (PORTALED TO BODY FOR FULL-SCREEN MOBILE SUPPORT) */}
      {filterModalOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            onClick={() => setFilterModalOpen(false)}
            className="fixed inset-0 z-[95] flex items-end justify-center bg-slate-950/60 backdrop-blur-xs sm:items-center sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-page-enter max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl dark:border-zinc-800 dark:bg-zinc-900"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3.5 dark:border-zinc-800">
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#e6f7f1] text-[#0f2924] dark:bg-emerald-950 dark:text-emerald-300">
                    <SlidersHorizontal className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      Filter &amp; Sort Transactions
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-zinc-400">Refine activity in {group.name}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setFilterModalOpen(false)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-zinc-400 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-300">
                    Status
                  </label>
                  <div className="mt-1.5 grid grid-cols-3 gap-2">
                    {[
                      { id: "ALL" as const, label: "All" },
                      { id: "PENDING" as const, label: "Unsettled" },
                      { id: "COMPLETED" as const, label: "Settled" },
                    ].map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setDraftStatus(item.id)}
                        className={`h-9 rounded-xl border text-xs font-bold transition cursor-pointer ${
                          draftStatus === item.id
                            ? "border-[#0f2924] dark:border-emerald-500 bg-[#0f2924] dark:bg-emerald-500 dark:text-zinc-950 text-white"
                            : "border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-300">
                    <Calendar className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                    Date Range
                  </label>
                  <div className="relative mt-1.5">
                    <select
                      value={draftDateFilter}
                      onChange={(e) => setDraftDateFilter(e.target.value as DateFilterOption)}
                      className="h-10 w-full appearance-none rounded-xl border border-slate-300 bg-slate-50 pr-9 pl-3.5 text-xs font-bold text-slate-900 outline-none focus:border-[#0f2924] dark:border-zinc-700 dark:bg-zinc-800 dark:text-white cursor-pointer"
                    >
                      <option value="ALL">All Dates</option>
                      <option value="TODAY">Today</option>
                      <option value="LAST_7_DAYS">Last 7 Days</option>
                      <option value="THIS_MONTH">This Month</option>
                      <option value="CUSTOM">Custom Range</option>
                    </select>
                    <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-zinc-400" />
                  </div>

                  {draftDateFilter === "CUSTOM" && (
                    <div className="mt-2.5 grid grid-cols-2 gap-2.5 rounded-xl border border-emerald-200 bg-[#e6f7f1]/50 p-3 dark:border-emerald-800 dark:bg-emerald-950/30">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-200">From</label>
                        <input
                          type="date"
                          value={draftFromDate}
                          onChange={(e) => setDraftFromDate(e.target.value)}
                          className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-900 outline-none focus:border-[#0f2924] dark:border-zinc-700 dark:bg-zinc-900 dark:text-white dark:[color-scheme:dark]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-200">To</label>
                        <input
                          type="date"
                          value={draftToDate}
                          onChange={(e) => setDraftToDate(e.target.value)}
                          className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-900 outline-none focus:border-[#0f2924] dark:border-zinc-700 dark:bg-zinc-900 dark:text-white dark:[color-scheme:dark]"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-300">
                      <Filter className="h-3 w-3 text-emerald-700 dark:text-emerald-400" />
                      Paid By
                    </label>
                    <div className="relative mt-1.5">
                      <select
                        value={draftPaidBy}
                        onChange={(e) => setDraftPaidBy(e.target.value)}
                        className="h-10 w-full appearance-none rounded-xl border border-slate-300 bg-slate-50 pr-9 pl-3 text-xs font-bold text-slate-900 outline-none focus:border-[#0f2924] dark:border-zinc-700 dark:bg-zinc-800 dark:text-white cursor-pointer"
                      >
                        <option value="ALL">Everyone</option>
                        {membersList.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-zinc-400" />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-300">
                      Split Type
                    </label>
                    <div className="relative mt-1.5">
                      <select
                        value={draftSplitType}
                        onChange={(e) => setDraftSplitType(e.target.value as "ALL" | SplitMethod)}
                        className="h-10 w-full appearance-none rounded-xl border border-slate-300 bg-slate-50 pr-9 pl-3 text-xs font-bold text-slate-900 outline-none focus:border-[#0f2924] dark:border-zinc-700 dark:bg-zinc-800 dark:text-white cursor-pointer"
                      >
                        <option value="ALL">All Types</option>
                        <option value="EQUAL">Equal</option>
                        <option value="EXACT">Exact Amount</option>
                        <option value="PERCENTAGE">Percentage (%)</option>
                        <option value="SHARES">Shares</option>
                      </select>
                      <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-zinc-400" />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-300">
                    <ArrowUpDown className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                    Sort By
                  </label>
                  <div className="relative mt-1.5">
                    <select
                      value={draftSort}
                      onChange={(e) => setDraftSort(e.target.value as ExpenseSortOption)}
                      className="h-10 w-full appearance-none rounded-xl border border-slate-300 bg-slate-50 pr-9 pl-3.5 text-xs font-bold text-slate-900 outline-none focus:border-[#0f2924] dark:border-zinc-700 dark:bg-zinc-800 dark:text-white cursor-pointer"
                    >
                      <option value="RECENT">Latest Date &amp; Time First</option>
                      <option value="AMOUNT_DESC">Amount: High to Low</option>
                      <option value="AMOUNT_ASC">Amount: Low to High</option>
                      <option value="MY_SHARE_DESC">Your Share: High to Low</option>
                    </select>
                    <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-zinc-400" />
                  </div>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between gap-2.5 border-t border-slate-100 pt-4 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </button>
                <button
                  type="button"
                  onClick={applyFilterModal}
                  className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0f2924] dark:bg-emerald-500 dark:text-zinc-950 px-5 text-xs font-bold text-white shadow-xs transition hover:brightness-110 cursor-pointer"
                >
                  <Check className="h-4 w-4" />
                  Apply
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* LAZY-LOADED MODALS */}
      <Suspense fallback={null}>
        {isGroupCreator && group && membersModalOpen && (
          <GroupMembersModal
            open={membersModalOpen}
            groupId={group.id}
            groupName={group.name}
            members={membersList}
            onClose={() => setMembersModalOpen(false)}
            onMembersChanged={() => fetchGroupDetail(false)}
          />
        )}

        {group && editingExpense && (
          <EditExpenseModal
            open={Boolean(editingExpense)}
            groupId={group.id}
            expense={editingExpense}
            members={membersList}
            currencyCode={currencyCode}
            onClose={() => setEditingExpense(null)}
            onUpdated={() => fetchGroupDetail(false)}
          />
        )}

        {shareModalOpen && (
          <ShareModal
            groupId={group?.id || ""}
            isOpen={shareModalOpen}
            setIsOpen={setShareModalOpen}
            token={shareToken ?? undefined}
          />
        )}
      </Suspense>
    </AppLayout>
  );
}
