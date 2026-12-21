import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  Banknote,
  BedDouble,
  Calendar,
  Camera,
  Car,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Divide,
  FileText,
  Film,
  FolderKanban,
  Landmark,
  Loader2,
  Percent,
  PieChart,
  Receipt,
  Repeat,
  Scale,
  ShoppingBag,
  SlidersHorizontal,
  Smartphone,
  Tag,
  UserCheck,
  UserPlus,
  Users,
  Utensils,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import AppLayout from "../components/AppLayout";

const API_BASE_URL = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

type SplitMethod = "EQUAL" | "EXACT" | "PERCENTAGE" | "SHARES";

interface MemberOption {
  id: string;
  name: string;
  email: string;
}

interface GroupOption {
  id: string;
  name: string;
  members: MemberOption[];
}

const CATEGORIES = [
  "Food",
  "Transportation",
  "Shopping",
  "Hotel",
  "Entertainment",
  "Utilities",
  "Other",
] as const;

const CATEGORY_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  Food: Utensils,
  Transportation: Car,
  Shopping: ShoppingBag,
  Hotel: BedDouble,
  Entertainment: Film,
  Utilities: Zap,
  Other: Tag,
};

const PAYMENT_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  UPI: Smartphone,
  CASH: Banknote,
  CARD: CreditCard,
  BANK: Landmark,
  OTHER: Wallet,
};

function formatFriendlyDate(dateStr: string): string {
  if (!dateStr) return "Select date";
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function formatINR(value: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function sanitizeDecimal(raw: string, maxDecimals = 2): string {
  const cleaned = raw.replace(/[^0-9.]/g, "");
  const parts = cleaned.split(".");
  if (parts.length <= 1) return cleaned;
  return `${parts[0]}.${parts.slice(1).join("").slice(0, maxDecimals)}`;
}

function getAuthHeaders(): HeadersInit {
  const token = localStorage.getItem("splitmate_token");
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

function normalizeMembers(rawMembers: unknown): MemberOption[] {
  if (!Array.isArray(rawMembers)) return [];
  return rawMembers.map((m, idx) => {
    const obj = (m && typeof m === "object" ? m : {}) as Record<string, unknown>;
    const nestedUser =
      obj.user && typeof obj.user === "object"
        ? (obj.user as Record<string, unknown>)
        : {};
    const rawId = String(obj.userId ?? obj.id ?? obj._id ?? `m_${idx}`);
    const isCurrentUser =
      obj.isCurrentUser === true || rawId === "you" || rawId === "current_user";

    return {
      id: rawId === "current_user" ? "you" : rawId,
      name: String(
        obj.name ??
          obj.fullName ??
          nestedUser.name ??
          nestedUser.fullName ??
          (isCurrentUser ? "You" : `Member ${idx + 1}`),
      ),
      email: String(obj.email ?? nestedUser.email ?? ""),
    };
  });
}

export default function Expenses() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const initialGroupId = searchParams.get("groupId") || "";
  const editExpenseId = searchParams.get("editExpenseId") || "";
  const isEditing = Boolean(editExpenseId);
  const hydratedEditRef = useRef<string>("");

  const [groups, setGroups] = useState<GroupOption[]>(() => {
    try {
      const cachedRaw = localStorage.getItem("splitmate_groups_cache_v1");
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((g: Record<string, unknown>) => ({
            id: String(g.id ?? g._id ?? ""),
            name: String(g.name ?? "Untitled Group"),
            members: normalizeMembers(g.members),
          }));
        }
      }
      if (initialGroupId) {
        const singleRaw = localStorage.getItem(`splitmate_group_cache:${initialGroupId}`);
        if (singleRaw) {
          const single = JSON.parse(singleRaw) as Record<string, unknown>;
          if (single && single.id) {
            return [
              {
                id: String(single.id),
                name: String(single.name ?? "Group"),
                members: normalizeMembers(single.members),
              },
            ];
          }
        }
      }
    } catch {
      // ignore cache parse errors
    }
    return [];
  });
  const [groupId, setGroupId] = useState(() => {
    if (initialGroupId) return initialGroupId;
    return groups[0]?.id || "";
  });
  const [loadingGroups, setLoadingGroups] = useState(() => groups.length === 0);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Simple main-screen fields
  const [title, setTitle] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [category, setCategory] = useState("Food");
  const [expenseDate, setExpenseDate] = useState(
    () => new Date().toISOString().split("T")[0],
  );
  const [paymentMethod, setPaymentMethod] = useState("UPI");
  const [paidById, setPaidById] = useState("");
  const [notes, setNotes] = useState("");
  const [isRecurring, setIsRecurring] = useState(false);
  const [receiptPhoto, setReceiptPhoto] = useState<string | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarView, setCalendarView] = useState<"DAYS" | "MONTHS" | "YEARS">("DAYS");
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [newMemberEmail, setNewMemberEmail] = useState("");
  const [addingMember, setAddingMember] = useState(false);
  const [addMemberError, setAddMemberError] = useState<string | null>(null);

  // Split mode & secondary split-table screen toggle
  const [showSplitTable, setShowSplitTable] = useState(false);
  const [splitMethod, setSplitMethod] = useState<SplitMethod>("EQUAL");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [exactMap, setExactMap] = useState<Record<string, string>>({});
  const [percentMap, setPercentMap] = useState<Record<string, string>>({});
  const [sharesMap, setSharesMap] = useState<Record<string, string>>({});

  const fetchGroups = useCallback(async (silent = false) => {
    if (!silent) setLoadingGroups(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/groups`, {
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error("Unable to load groups.");
      const data = await res.json();
      const rawGroups = Array.isArray(data?.data)
        ? data.data
        : Array.isArray(data)
          ? data
          : [];
      const mapped: GroupOption[] = rawGroups.map((g: Record<string, unknown>) => ({
        id: String(g.id ?? g._id ?? ""),
        name: String(g.name ?? "Untitled Group"),
        members: normalizeMembers(g.members),
      }));
      setGroups(mapped);
      if (mapped.length > 0) {
        setGroupId((prev) => {
          if (prev && mapped.some((g) => g.id === prev)) return prev;
          const chosen = mapped.find((g) => g.id === initialGroupId) || mapped[0];
          return chosen.id;
        });
      }
    } catch (err) {
      if (!silent) {
        setErrorMessage(
          err instanceof Error ? err.message : "Failed to load your groups.",
        );
      }
    } finally {
      if (!silent) setLoadingGroups(false);
    }
  }, [initialGroupId]);

  useEffect(() => {
    void fetchGroups(groups.length > 0);
  }, [fetchGroups]);

  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === groupId) || groups[0] || { id: "", name: "", members: [] },
    [groups, groupId],
  );

  // Reset member defaults whenever group changes (unless prefilled for edit)
  useEffect(() => {
    const members = selectedGroup.members;
    if (members.length === 0) return;
    if (isEditing && hydratedEditRef.current === editExpenseId) return;

    const currentUser = members.find((m) => m.name.toLowerCase() === "you") || members[0];
    setPaidById(currentUser.id);
    setSelectedIds(members.map((m) => m.id));

    const eqPct = (100 / members.length).toFixed(2);
    const nextShares: Record<string, string> = {};
    const nextPct: Record<string, string> = {};
    const nextExact: Record<string, string> = {};
    members.forEach((m) => {
      nextShares[m.id] = "1";
      nextPct[m.id] = eqPct;
      nextExact[m.id] = "";
    });
    setSharesMap(nextShares);
    setPercentMap(nextPct);
    setExactMap(nextExact);
  }, [selectedGroup, isEditing, editExpenseId]);

  // Hydrate form when editing an existing expense
  useEffect(() => {
    if (!isEditing || !selectedGroup.id || selectedGroup.members.length === 0) return;
    if (hydratedEditRef.current === editExpenseId) return;

    const members = selectedGroup.members;
    const stateObj = (location.state ?? {}) as { editExpense?: Record<string, unknown> };

    function applyExpenseToForm(exp: Record<string, unknown>) {
      hydratedEditRef.current = editExpenseId;
      setTitle(String(exp.title ?? ""));
      const total = Number(exp.totalAmount ?? exp.amount ?? 0);
      setAmountInput(total > 0 ? total.toFixed(2) : "");
      setCategory(String(exp.category ?? "Food"));
      setPaymentMethod(String(exp.paymentMethod ?? "UPI").toUpperCase());

      const rawDate = String(exp.date ?? exp.expenseDate ?? exp.createdAt ?? "");
      const parsedDate = new Date(rawDate);
      if (!Number.isNaN(parsedDate.getTime())) {
        setExpenseDate(parsedDate.toISOString().split("T")[0]);
      }

      const rawNotes = String(exp.notes ?? "");
      if (rawNotes.includes("[Recurring Monthly]")) {
        setIsRecurring(true);
        setNotes(rawNotes.replace("[Recurring Monthly]", "").trim());
      } else {
        setIsRecurring(false);
        setNotes(rawNotes);
      }

      const payersArr = Array.isArray(exp.payers) ? (exp.payers as Array<Record<string, unknown>>) : [];
      const resolvedPaidBy = String(exp.paidById ?? exp.paidByMemberId ?? payersArr[0]?.memberId ?? "");
      if (resolvedPaidBy && members.some((m) => m.id === resolvedPaidBy)) {
        setPaidById(resolvedPaidBy);
      }

      const rawSplitType = String(exp.splitType ?? "EQUAL").toUpperCase();
      const method: SplitMethod =
        rawSplitType === "EXACT" || rawSplitType === "PERCENTAGE" || rawSplitType === "SHARES"
          ? rawSplitType
          : "EQUAL";
      setSplitMethod(method);

      const splitsArr = Array.isArray(exp.splits) ? (exp.splits as Array<Record<string, unknown>>) : [];
      if (splitsArr.length > 0) {
        const activeSplitIds = splitsArr
          .filter((s) => Number(s.amount ?? 0) > 0.001)
          .map((s) => String(s.memberId ?? s.id ?? ""))
          .filter((id) => members.some((m) => m.id === id));
        if (activeSplitIds.length > 0) {
          setSelectedIds(activeSplitIds);
        }

        const nextExact: Record<string, string> = {};
        const nextPct: Record<string, string> = {};
        const nextShares: Record<string, string> = {};
        members.forEach((m) => {
          const found = splitsArr.find((s) => String(s.memberId ?? s.id ?? "") === m.id);
          const amt = Number(found?.amount ?? 0);
          nextExact[m.id] = amt > 0 ? amt.toFixed(2) : "";
          nextPct[m.id] = total > 0 ? ((amt / total) * 100).toFixed(2) : "0";
          nextShares[m.id] = amt > 0 ? "1" : "0";
        });
        setExactMap(nextExact);
        setPercentMap(nextPct);
        setSharesMap(nextShares);
      }
    }

    if (stateObj.editExpense && String(stateObj.editExpense.id ?? "") === editExpenseId) {
      applyExpenseToForm(stateObj.editExpense);
      return;
    }

    let cancelled = false;
    async function loadExpense() {
      try {
        const res = await fetch(
          `${API_BASE_URL}/api/v1/groups/${encodeURIComponent(selectedGroup.id)}`,
          { headers: getAuthHeaders() },
        );
        const payload = await res.json().catch(() => ({}));
        if (!res.ok || cancelled) return;
        const rawGroup = (payload.data ?? payload.group ?? payload) as Record<string, unknown>;
        const rawExpenses = Array.isArray(rawGroup.expenses) ? rawGroup.expenses : [];
        const match = rawExpenses.find(
          (e: Record<string, unknown>) => String(e.id ?? e._id ?? "") === editExpenseId,
        ) as Record<string, unknown> | undefined;
        if (match && !cancelled) {
          applyExpenseToForm(match);
        }
      } catch {
        // ignore
      }
    }
    void loadExpense();
    return () => {
      cancelled = true;
    };
  }, [isEditing, editExpenseId, selectedGroup, location.state]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (!showSplitTable) return;
    window.history.pushState({ splitmateOverlay: "splitTable" }, "");
    const onPopState = () => {
      setShowSplitTable(false);
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
    };
  }, [showSplitTable]);

  const totalPaise = useMemo(() => {
    const n = parseFloat(amountInput);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.round(n * 100);
  }, [amountInput]);

  const splitCheck = useMemo(() => {
    const members = selectedGroup.members;
    if (members.length === 0 || totalPaise <= 0) {
      return {
        isValid: false,
        hint: totalPaise <= 0 ? "Enter an amount above ₹0" : "No members in group",
        rows: members.map((m) => ({ ...m, owed: 0 })),
      };
    }

    if (splitMethod === "EQUAL") {
      const included = members.filter((m) => selectedIds.includes(m.id));
      if (included.length === 0) {
        return {
          isValid: false,
          hint: "Select at least 1 member",
          rows: members.map((m) => ({ ...m, owed: 0 })),
        };
      }
      const base = Math.floor(totalPaise / included.length);
      let rem = totalPaise - base * included.length;
      const owedMap: Record<string, number> = {};
      included.forEach((m) => {
        const extra = rem > 0 ? 1 : 0;
        if (rem > 0) rem -= 1;
        owedMap[m.id] = (base + extra) / 100;
      });
      return {
        isValid: true,
        hint: `${formatINR(base / 100)}/person`,
        rows: members.map((m) => ({ ...m, owed: owedMap[m.id] ?? 0 })),
      };
    }

    if (splitMethod === "EXACT") {
      let sumPaise = 0;
      const rows = members.map((m) => {
        const val = parseFloat(exactMap[m.id] || "0");
        const p = Number.isFinite(val) && val > 0 ? Math.round(val * 100) : 0;
        sumPaise += p;
        return { ...m, owed: p / 100 };
      });
      const diff = (totalPaise - sumPaise) / 100;
      const isValid = Math.abs(totalPaise - sumPaise) <= 1;
      return {
        isValid,
        hint: isValid ? "Exact match" : `${diff > 0 ? "Remaining" : "Over by"} ${formatINR(Math.abs(diff))}`,
        rows,
      };
    }

    if (splitMethod === "PERCENTAGE") {
      let sumPct = 0;
      const pcts = members.map((m) => {
        const v = parseFloat(percentMap[m.id] || "0");
        const clean = Number.isFinite(v) && v >= 0 ? v : 0;
        sumPct += clean;
        return clean;
      });
      const rawPaise = pcts.map((pct) => Math.floor((totalPaise * pct) / 100));
      let rem = totalPaise - rawPaise.reduce((a, b) => a + b, 0);
      const isValid = Math.abs(sumPct - 100) < 0.05;
      const rows = members.map((m, i) => {
        const extra = isValid && rem > 0 ? 1 : 0;
        if (isValid && rem > 0) rem -= 1;
        return { ...m, owed: (rawPaise[i] + extra) / 100 };
      });
      return {
        isValid,
        hint: `Total: ${sumPct.toFixed(1)}% / 100%`,
        rows,
      };
    }

    // SHARES
    const weights = members.map((m) => {
      const v = parseFloat(sharesMap[m.id] || "0");
      return Number.isFinite(v) && v >= 0 ? v : 0;
    });
    const totalW = weights.reduce((a, b) => a + b, 0);
    if (totalW <= 0) {
      return {
        isValid: false,
        hint: "Assign at least 1 share",
        rows: members.map((m) => ({ ...m, owed: 0 })),
      };
    }
    const rawPaise = weights.map((w) => Math.floor((totalPaise * w) / totalW));
    let rem = totalPaise - rawPaise.reduce((a, b) => a + b, 0);
    const rows = members.map((m, i) => {
      const extra = rem > 0 ? 1 : 0;
      if (rem > 0) rem -= 1;
      return { ...m, owed: (rawPaise[i] + extra) / 100 };
    });
    return {
      isValid: true,
      hint: `${totalW} total shares`,
      rows,
    };
  }, [selectedGroup.members, totalPaise, splitMethod, selectedIds, exactMap, percentMap, sharesMap]);

  const paidByMember = selectedGroup.members.find((m) => m.id === paidById);
  const splitLabel =
    splitMethod === "EQUAL"
      ? selectedIds.length === selectedGroup.members.length
        ? "equally"
        : `equally (${selectedIds.length})`
      : splitMethod === "EXACT"
        ? "by exact amounts"
        : splitMethod === "PERCENTAGE"
          ? "by percentage"
          : "by shares";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedGroup.id || !title.trim() || !splitCheck.isValid || submitting) return;

    setSubmitting(true);
    setErrorMessage(null);
    try {
      const finalNotes = [notes.trim(), isRecurring ? "[Recurring Monthly]" : ""].filter(Boolean).join(" ");
      const endpoint = isEditing
        ? `${API_BASE_URL}/api/v1/groups/${encodeURIComponent(selectedGroup.id)}/expenses/${encodeURIComponent(editExpenseId)}`
        : `${API_BASE_URL}/api/v1/groups/${encodeURIComponent(selectedGroup.id)}/expenses`;
      const res = await fetch(endpoint, {
        method: isEditing ? "PATCH" : "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          title: title.trim(),
          amount: totalPaise / 100,
          category,
          paymentMethod,
          date: expenseDate,
          ...(finalNotes ? { notes: finalNotes } : {}),
          splitType: splitMethod,
          paidByMemberId: paidById,
          splits: splitCheck.rows.map((r) => ({ memberId: r.id, amount: r.owed })),
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.message || "Failed to save expense.");

      const createdId = String(payload?.data?.id ?? payload?.expense?.id ?? payload?.id ?? "");
      if (!isEditing && createdId && receiptPhoto) {
        try {
          localStorage.setItem(`splitmate_receipt_${createdId}`, receiptPhoto);
        } catch {
          // ignore storage quota errors
        }
      }

      window.dispatchEvent(new Event("splitmate:expenses-updated"));
      window.dispatchEvent(new Event("splitmate:notifications-refresh"));
      if (isEditing) {
        navigate(`/expenses/${encodeURIComponent(editExpenseId)}?groupId=${encodeURIComponent(selectedGroup.id)}`, {
          replace: true,
        });
      } else {
        navigate(`/groups/${selectedGroup.id}`, { replace: true });
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to save expense.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleInstantAddMember(e: React.FormEvent) {
    e.preventDefault();
    const cleanEmail = newMemberEmail.trim().toLowerCase();
    if (!cleanEmail || !selectedGroup || addingMember) return;
    setAddingMember(true);
    setAddMemberError(null);
    try {
      const res = await fetch(
        `${API_BASE_URL}/api/v1/groups/${encodeURIComponent(selectedGroup.id)}/members`,
        {
          method: "POST",
          headers: getAuthHeaders(),
          body: JSON.stringify({ email: cleanEmail }),
        },
      );
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload?.message || payload?.error?.message || "User is not registered on SplitMate.");
      }
      const updatedGroup = (payload?.data ?? payload?.group ?? payload) as Record<string, unknown>;
      const updatedMembers = normalizeMembers(updatedGroup.members);
      if (updatedMembers.length > 0) {
        setGroups((prev) =>
          prev.map((g) => (g.id === selectedGroup.id ? { ...g, members: updatedMembers } : g)),
        );
        setSelectedIds(updatedMembers.map((m) => m.id));
      }
      setNewMemberEmail("");
      setAddMemberOpen(false);
    } catch (err) {
      setAddMemberError(err instanceof Error ? err.message : "Could not add member.");
    } finally {
      setAddingMember(false);
    }
  }

  function handleExactChange(memberId: string, rawVal: string) {
    const clean = sanitizeDecimal(rawVal);
    const others = selectedGroup.members.filter((m) => m.id !== memberId);
    if (others.length === 0 || totalPaise <= 0) {
      setExactMap((prev) => ({ ...prev, [memberId]: clean }));
      return;
    }
    const enteredPaise = Math.min(totalPaise, Math.round((parseFloat(clean) || 0) * 100));
    const remainingPaise = Math.max(0, totalPaise - enteredPaise);
    const base = Math.floor(remainingPaise / others.length);
    let rem = remainingPaise % others.length;
    const next: Record<string, string> = { [memberId]: clean };
    others.forEach((m) => {
      const share = base + (rem > 0 ? 1 : 0);
      if (rem > 0) rem -= 1;
      next[m.id] = (share / 100).toFixed(2);
    });
    setExactMap(next);
  }

  function handlePercentChange(memberId: string, rawVal: string) {
    const clean = sanitizeDecimal(rawVal);
    const others = selectedGroup.members.filter((m) => m.id !== memberId);
    if (others.length === 0) {
      setPercentMap((prev) => ({ ...prev, [memberId]: clean }));
      return;
    }
    const enteredBps = Math.min(10000, Math.round((parseFloat(clean) || 0) * 100));
    const remainingBps = Math.max(0, 10000 - enteredBps);
    const base = Math.floor(remainingBps / others.length);
    let rem = remainingBps % others.length;
    const next: Record<string, string> = { [memberId]: clean };
    others.forEach((m) => {
      const bps = base + (rem > 0 ? 1 : 0);
      if (rem > 0) rem -= 1;
      next[m.id] = (bps / 100).toFixed(2).replace(/\.00$/, "");
    });
    setPercentMap(next);
  }

  // =========================================================================
  // VIEW 2: SPLIT OPTIONS TABLE (WHEN USER CLICKS THE SPLIT PILL)
  // =========================================================================
  if (showSplitTable) {
    const tabs: Array<{ id: SplitMethod; label: string; sub: string; icon: React.ElementType }> = [
      { id: "EQUAL", label: "Equally", sub: "Even split", icon: Divide },
      { id: "EXACT", label: "Exact", sub: "Fixed ₹", icon: Receipt },
      { id: "PERCENTAGE", label: "Percent", sub: "% share", icon: Percent },
      { id: "SHARES", label: "Shares", sub: "By ratio", icon: PieChart },
    ];

    return (
      <AppLayout
        title="Split options"
        headerActions={
          <button
            type="button"
            onClick={() => setShowSplitTable(false)}
            className="rounded-full bg-[#0f2924] px-3.5 py-1.5 text-xs font-bold text-white dark:bg-emerald-500 dark:text-zinc-950 cursor-pointer"
          >
            Done
          </button>
        }
      >
        <div className="mx-auto max-w-lg space-y-4 pb-16">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setShowSplitTable(false)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-zinc-300 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to expense
            </button>
            <span
              className={`text-xs font-bold tabular-nums ${
                splitCheck.isValid ? "text-emerald-600" : "text-orange-600"
              }`}
            >
              {splitCheck.hint}
            </span>
          </div>

          {/* SLEEK SEGMENTED PILL CAPSULE (NO BOXES) */}
          <div className="flex items-center rounded-full bg-[#e6f7f1] p-1 dark:bg-zinc-900">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = splitMethod === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSplitMethod(tab.id)}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-full py-2 text-xs font-bold transition cursor-pointer ${
                    active
                      ? "bg-[#0f2924] text-white shadow-sm dark:bg-emerald-500 dark:text-zinc-950"
                      : "text-[#0f2924]/75 hover:text-[#0f2924] dark:text-zinc-400 dark:hover:text-white"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* MEMBER TABLE */}
          <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
            {splitCheck.rows.map((member) => {
              const checked = selectedIds.includes(member.id);
              return (
                <div
                  key={member.id}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {splitMethod === "EQUAL" && (
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedIds((prev) =>
                            prev.includes(member.id)
                              ? prev.filter((id) => id !== member.id)
                              : [...prev, member.id],
                          )
                        }
                        className="h-4 w-4 rounded accent-[#0f2924] dark:accent-emerald-500 cursor-pointer"
                      />
                    )}
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#e6f7f1] text-xs font-bold text-[#0f2924] dark:bg-emerald-950 dark:text-emerald-300">
                      {member.name.charAt(0).toUpperCase()}
                    </div>
                    <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                      {member.name}
                    </span>
                  </div>

                  {splitMethod === "EQUAL" ? (
                    <span className="text-sm font-bold tabular-nums text-[#0f2924] dark:text-zinc-200">
                      {formatINR(member.owed)}
                    </span>
                  ) : splitMethod === "EXACT" ? (
                    <div className="flex items-center gap-1 rounded-full bg-[#e6f7f1]/80 px-3 py-1.5 dark:bg-emerald-950/50">
                      <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">₹</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="0.00"
                        value={exactMap[member.id] ?? ""}
                        onChange={(e) => handleExactChange(member.id, e.target.value)}
                        className="w-20 bg-transparent text-right text-sm font-extrabold text-[#0f2924] tabular-nums outline-none dark:text-white"
                      />
                    </div>
                  ) : splitMethod === "PERCENTAGE" ? (
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-500 tabular-nums">
                        {formatINR(member.owed)}
                      </span>
                      <div className="flex items-center gap-1 rounded-full bg-[#e6f7f1]/80 px-3 py-1.5 dark:bg-emerald-950/50">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={percentMap[member.id] ?? ""}
                          onChange={(e) => handlePercentChange(member.id, e.target.value)}
                          className="w-14 bg-transparent text-right text-sm font-extrabold text-[#0f2924] tabular-nums outline-none dark:text-white"
                        />
                        <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">%</span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-500 tabular-nums">
                        {formatINR(member.owed)}
                      </span>
                      <div className="flex items-center gap-1 rounded-full bg-[#e6f7f1]/80 px-3 py-1.5 dark:bg-emerald-950/50">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={sharesMap[member.id] ?? "1"}
                          onChange={(e) =>
                            setSharesMap((prev) => ({
                              ...prev,
                              [member.id]: sanitizeDecimal(e.target.value),
                            }))
                          }
                          className="w-12 bg-transparent text-right text-sm font-extrabold text-[#0f2924] tabular-nums outline-none dark:text-white"
                        />
                        <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">×</span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setShowSplitTable(false)}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#0f2924] text-sm font-bold text-white hover:brightness-110 dark:bg-emerald-500 dark:text-zinc-950 cursor-pointer"
          >
            <Check className="h-4 w-4" />
            Apply split
          </button>
        </div>
      </AppLayout>
    );
  }

  // =========================================================================
  // VIEW 1: SIMPLE & CLEAN ADD EXPENSE SCREEN
  // =========================================================================
  return (
    <AppLayout title={isEditing ? "Edit expense" : "Add expense"}>
      <div className="w-full pb-16">
        {loadingGroups ? (
          <div className="flex items-center justify-center py-16 text-sm text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#0f2924] dark:text-emerald-400" />
            Loading groups...
          </div>
        ) : groups.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center dark:border-zinc-800">
            <Users className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-2 text-sm font-bold text-slate-800 dark:text-white">
              Create a group first
            </p>
            <p className="mt-1 text-xs text-slate-500">
              You need at least one group to add an expense.
            </p>
            <button
              type="button"
              onClick={() => navigate("/group")}
              className="mt-4 rounded-full bg-[#0f2924] px-5 py-2 text-xs font-bold text-white dark:bg-emerald-500 dark:text-zinc-950 cursor-pointer"
            >
              Go to Groups
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-5 md:grid-cols-12 md:items-start">
            <div className="space-y-4 md:col-span-7">
            {errorMessage && (
              <div className="flex items-center gap-2 rounded-2xl bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* HERO SPLIT-RECEIPT AMOUNT & GROUP CARD (DEEP ZIG-ZAG WITH GAP) */}
            <div className="animate-receipt-drop space-y-2">
              {/* TOP DARK FOREST RECEIPT HALF */}
              <div className="overflow-hidden rounded-t-3xl drop-shadow-sm">
                <div className="bg-[#1c3238] px-4 pt-3.5 pb-3 text-white">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-200/85">
                      <FolderKanban className="h-3.5 w-3.5 text-emerald-300" />
                      Group
                    </span>
                    <div className="relative">
                      <select
                        value={selectedGroup.id}
                        onChange={(e) => setGroupId(e.target.value)}
                        className="h-7.5 appearance-none rounded-full bg-white/15 pr-7 pl-3 text-xs font-bold text-white outline-none backdrop-blur-xs cursor-pointer"
                      >
                        {groups.map((g) => (
                          <option key={g.id} value={g.id} className="text-slate-900">
                            {g.name}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-emerald-200" />
                    </div>
                  </div>

                  <div className="mt-2.5 text-center">
                    <p className="inline-flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider text-emerald-200/80">
                      <Receipt className="h-3 w-3" />
                      Total Amount
                    </p>
                    <div className="mt-0.5 flex items-center justify-center gap-1">
                      <span className="font-display text-2xl font-extrabold text-emerald-300">
                        ₹
                      </span>
                      <input
                        type="text"
                        required
                        inputMode="decimal"
                        placeholder="0.00"
                        value={amountInput}
                        onChange={(e) => setAmountInput(sanitizeDecimal(e.target.value))}
                        className="w-36 bg-transparent text-center font-display text-3xl font-extrabold tabular-nums text-white placeholder:text-white/30 outline-none"
                      />
                    </div>
                  </div>
                </div>
                <svg
                  viewBox="0 0 240 16"
                  preserveAspectRatio="none"
                  className="block h-3.5 w-full text-[#1c3238]"
                  aria-hidden="true"
                >
                  <polygon
                    fill="currentColor"
                    points="0,0 240,0 240,2 225,16 210,2 195,16 180,2 165,16 150,2 135,16 120,2 105,16 90,2 75,16 60,2 45,16 30,2 15,16 0,2"
                  />
                </svg>
              </div>

              {/* BOTTOM WARM WHITE RECEIPT HALF WITH MATCHING DEEP ZIG-ZAG TOP */}
              <div className="overflow-hidden rounded-b-3xl drop-shadow-sm">
                <svg
                  viewBox="0 0 240 16"
                  preserveAspectRatio="none"
                  className="block h-3.5 w-full text-[#fffdf9] dark:text-zinc-900"
                  aria-hidden="true"
                >
                  <polygon
                    fill="currentColor"
                    points="0,16 240,16 240,14 225,0 210,14 195,0 180,14 165,0 150,14 135,0 120,14 105,0 90,14 75,0 60,14 45,0 30,14 15,0 0,14"
                  />
                </svg>
                <div className="bg-[#fffdf9] px-4 pt-2 pb-4 dark:bg-zinc-900">
                {/* DESCRIPTION */}
                <div className="flex h-10 items-center gap-2.5 rounded-xl border border-slate-200/90 bg-white px-3 focus-within:border-[#0f2924] dark:border-zinc-800 dark:bg-zinc-950">
                  <FileText className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  <input
                    type="text"
                    required
                    placeholder="What is this expense for? (e.g. Dinner, Cab)"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full bg-transparent text-sm font-semibold text-slate-900 placeholder:text-slate-400 outline-none dark:text-white"
                  />
                </div>

                {/* ORDERED 2-PER-ROW OPTIONS GRID */}
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  {/* ROW 1: CATEGORY & PAYMENT METHOD */}
                  <div className="relative flex items-center">
                    {React.createElement(CATEGORY_ICONS[category] || Tag, {
                      className: "pointer-events-none absolute left-3 h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400",
                    })}
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      aria-label="Category"
                      className="h-9 w-full appearance-none rounded-xl border border-slate-200 bg-white pr-7 pl-8.5 text-xs font-semibold text-slate-700 outline-none hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200 cursor-pointer"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-slate-400" />
                  </div>

                  <div className="relative flex items-center">
                    {React.createElement(PAYMENT_ICONS[paymentMethod] || CreditCard, {
                      className: "pointer-events-none absolute left-3 h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400",
                    })}
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      aria-label="Payment method"
                      className="h-9 w-full appearance-none rounded-xl border border-slate-200 bg-white pr-7 pl-8.5 text-xs font-semibold text-slate-700 outline-none hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200 cursor-pointer"
                    >
                      <option value="UPI">UPI</option>
                      <option value="CASH">Cash</option>
                      <option value="CARD">Card</option>
                      <option value="BANK">Bank</option>
                      <option value="OTHER">Other</option>
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-slate-400" />
                  </div>

                  {/* ROW 2: CUSTOM CALENDAR DATE & RECURRING MONTHLY */}
                  <button
                    type="button"
                    onClick={() => setCalendarOpen(true)}
                    className="inline-flex h-9 w-full items-center justify-between gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <Calendar className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                      <span className="truncate">{formatFriendlyDate(expenseDate)}</span>
                    </span>
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsRecurring((prev) => !prev)}
                    className={`inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition cursor-pointer ${
                      isRecurring
                        ? "border-[#0f2924] bg-[#0f2924] text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-zinc-950"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
                    }`}
                  >
                    <Repeat className="h-3.5 w-3.5" />
                    <span>{isRecurring ? "Monthly: On" : "Monthly"}</span>
                  </button>

                  {/* ROW 3: BILL PHOTO (ONLY WHEN ADDING NEW EXPENSE) */}
                  {!isEditing && (
                    <label className="col-span-2 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-emerald-300 bg-[#e6f7f1]/50 px-3 text-xs font-semibold text-[#0f2924] transition hover:bg-[#e6f7f1] dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300 cursor-pointer">
                      <Camera className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                      <span>{receiptPhoto ? "Bill Photo Added (Tap to change)" : "Attach Bill Photo"}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const reader = new FileReader();
                          reader.onload = () => {
                            if (typeof reader.result === "string") setReceiptPhoto(reader.result);
                          };
                          reader.readAsDataURL(file);
                        }}
                      />
                    </label>
                  )}
                </div>

                {/* OPTIONAL NOTES & RECEIPT PREVIEW */}
                <input
                  type="text"
                  placeholder="Add a note (optional)..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="mt-2.5 h-9 w-full rounded-xl border border-slate-200/80 bg-white px-3 text-xs font-medium text-slate-700 placeholder:text-slate-400 outline-none focus:border-[#0f2924] dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200"
                />
                {!isEditing && receiptPhoto && (
                  <div className="relative mt-2.5 overflow-hidden rounded-2xl border border-slate-200 dark:border-zinc-800">
                    <img src={receiptPhoto} alt="Bill receipt" className="max-h-36 w-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setReceiptPhoto(null)}
                      aria-label="Remove photo"
                      className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
              </div>
            </div>

            {/* PAYER & SPLIT CARD (STRICTLY ONE LINE) */}
            <div className="rounded-3xl border border-slate-200/80 bg-white px-3 py-2.5 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex flex-nowrap items-center justify-between gap-2">
                {/* PAID BY */}
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="flex h-6.5 w-6.5 shrink-0 items-center justify-center rounded-full bg-[#e6f7f1] text-[#0f2924] dark:bg-emerald-950/60 dark:text-emerald-400">
                    <UserCheck className="h-3.5 w-3.5" />
                  </span>
                  <span className="shrink-0 text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                    Paid by
                  </span>
                  <div className="relative min-w-0">
                    <select
                      value={paidById}
                      onChange={(e) => setPaidById(e.target.value)}
                      className="h-8 max-w-[115px] truncate appearance-none rounded-full bg-slate-100 pr-6 pl-2.5 text-xs font-bold text-slate-900 outline-none dark:bg-zinc-800 dark:text-white cursor-pointer"
                    >
                      {selectedGroup.members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute top-1/2 right-2 h-3 w-3 -translate-y-1/2 text-slate-500" />
                  </div>
                </div>

                {/* SPLIT BY */}
                <button
                  type="button"
                  onClick={() => setShowSplitTable(true)}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-[#e6f7f1] px-2.5 text-xs font-bold text-[#0f2924] transition hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300 cursor-pointer"
                >
                  {splitMethod === "EQUAL" ? (
                    <Divide className="h-3.5 w-3.5" />
                  ) : splitMethod === "PERCENTAGE" ? (
                    <Percent className="h-3.5 w-3.5" />
                  ) : splitMethod === "SHARES" ? (
                    <PieChart className="h-3.5 w-3.5" />
                  ) : (
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                  )}
                  <span>Split {splitLabel}</span>
                </button>
              </div>
            </div>

            </div>

            {/* RIGHT COLUMN: HANDY GROUP MEMBERS & SPLIT SUMMARY */}
            <div className="space-y-4 md:col-span-5 md:sticky md:top-20">
              {/* GROUP MEMBERS CARD (ALWAYS HANDY) */}
              <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#e6f7f1] text-[#0f2924] dark:bg-emerald-950/60 dark:text-emerald-400">
                      <Users className="h-3.5 w-3.5" />
                    </span>
                    <div>
                      <h2 className="text-xs font-bold text-slate-900 dark:text-white">
                        Group Members ({selectedGroup.members.length})
                      </h2>
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                        {selectedGroup.name}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setAddMemberOpen((prev) => !prev);
                        setAddMemberError(null);
                      }}
                      title="Add registered member to group"
                      aria-label="Add member"
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0f2924] text-white transition hover:brightness-110 dark:bg-emerald-500 dark:text-zinc-950 cursor-pointer"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowSplitTable(true)}
                      className="rounded-full bg-[#e6f7f1] px-3 py-1 text-xs font-bold text-[#0f2924] hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300 cursor-pointer"
                    >
                      Customize
                    </button>
                  </div>
                </div>

                {addMemberOpen && (
                  <div className="mt-3 space-y-2 rounded-2xl border border-emerald-200/80 bg-[#e6f7f1]/50 p-2.5 dark:border-emerald-900/50 dark:bg-emerald-950/25">
                    <div className="flex items-center gap-2">
                      <input
                        type="email"
                        placeholder="Registered user email..."
                        value={newMemberEmail}
                        onChange={(e) => setNewMemberEmail(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void handleInstantAddMember(e);
                          }
                        }}
                        className="h-9 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium outline-none focus:border-[#0f2924] dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                      />
                      <button
                        type="button"
                        disabled={addingMember || !newMemberEmail.trim()}
                        onClick={(e) => void handleInstantAddMember(e)}
                        className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl bg-[#0f2924] px-3 text-xs font-bold text-white disabled:opacity-50 dark:bg-emerald-500 dark:text-zinc-950 cursor-pointer"
                      >
                        {addingMember ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Add"}
                      </button>
                    </div>
                    {addMemberError && (
                      <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                        {addMemberError}
                      </p>
                    )}
                  </div>
                )}

                <div className="mt-3 divide-y divide-slate-100 dark:divide-zinc-800/80">
                  {selectedGroup.members.map((m) => {
                    const row = splitCheck.rows.find((r) => r.id === m.id);
                    const owed = row?.owed ?? 0;
                    const isPayer = m.id === paidById;
                    return (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-2 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-700 dark:bg-zinc-800 dark:text-zinc-200">
                            {m.name.charAt(0).toUpperCase()}
                          </span>
                          <span className="truncate font-semibold text-slate-800 dark:text-zinc-200">
                            {m.name}
                          </span>
                          {isPayer && (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400">
                              Paid
                            </span>
                          )}
                        </div>
                        <span className="shrink-0 font-bold tabular-nums text-slate-900 dark:text-white">
                          {totalPaise > 0 && splitCheck.isValid ? formatINR(owed) : "—"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="md:col-span-7">
            <button
              type="submit"
              disabled={!title.trim() || !splitCheck.isValid || submitting}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#0f2924] text-sm font-bold text-white shadow-sm transition hover:brightness-110 disabled:opacity-50 dark:bg-emerald-500 dark:text-zinc-950 cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-4 w-4" />
              )}
              <span>
                {submitting
                  ? "Saving..."
                  : isEditing
                    ? `Save Changes (${paidByMember ? paidByMember.name : "You"})`
                    : `Save Expense (${paidByMember ? paidByMember.name : "You"})`}
              </span>
            </button>
            </div>
          </form>
        )}
      </div>

      {/* CUSTOM EDITORIAL CALENDAR MODAL */}
      {calendarOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="animate-pop-in w-full max-w-sm overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center justify-between bg-[#e6f7f1] px-4 py-3.5 dark:bg-zinc-950">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-[#0f2924] dark:text-emerald-400" />
                <span className="font-display text-sm font-extrabold text-[#0f2924] dark:text-white">
                  Select Expense Date
                </span>
              </div>
              <button
                type="button"
                onClick={() => setCalendarOpen(false)}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-[#0f2924] shadow-2xs dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="p-4">
              {/* QUICK TODAY / YESTERDAY */}
              <div className="mb-3 flex gap-2">
                {[
                  { label: "Today", offset: 0 },
                  { label: "Yesterday", offset: -1 },
                ].map(({ label, offset }) => {
                  const d = new Date();
                  d.setDate(d.getDate() + offset);
                  const iso = d.toISOString().slice(0, 10);
                  const active = expenseDate === iso;
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => {
                        setExpenseDate(iso);
                        setCalendarOpen(false);
                      }}
                      className={`flex-1 rounded-full py-1.5 text-xs font-bold transition cursor-pointer ${
                        active
                          ? "bg-[#0f2924] text-white dark:bg-emerald-500 dark:text-zinc-950"
                          : "bg-[#f8f7f4] text-[#0f2924] hover:bg-[#e6f7f1] dark:bg-zinc-800 dark:text-zinc-200"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {/* MONTH & YEAR GOOGLE-CALENDAR HEADER + ARROWS */}
              <div className="mb-3 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setCalendarMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))
                  }
                  aria-label="Previous month"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#f8f7f4] text-[#0f2924] hover:bg-[#e6f7f1] dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setCalendarView((v) => (v === "MONTHS" ? "DAYS" : "MONTHS"))
                    }
                    className={`inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-extrabold transition cursor-pointer ${
                      calendarView === "MONTHS"
                        ? "bg-[#0f2924] text-white dark:bg-emerald-500 dark:text-zinc-950"
                        : "bg-[#f8f7f4] text-[#0f2924] hover:bg-[#e6f7f1] dark:bg-zinc-800 dark:text-white"
                    }`}
                  >
                    <span>{calendarMonth.toLocaleDateString("en-IN", { month: "long" })}</span>
                    <ChevronDown className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setCalendarView((v) => (v === "YEARS" ? "DAYS" : "YEARS"))
                    }
                    className={`inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-extrabold transition cursor-pointer ${
                      calendarView === "YEARS"
                        ? "bg-[#0f2924] text-white dark:bg-emerald-500 dark:text-zinc-950"
                        : "bg-[#f8f7f4] text-[#0f2924] hover:bg-[#e6f7f1] dark:bg-zinc-800 dark:text-white"
                    }`}
                  >
                    <span>{calendarMonth.getFullYear()}</span>
                    <ChevronDown className="h-3 w-3" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setCalendarMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))
                  }
                  aria-label="Next month"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#f8f7f4] text-[#0f2924] hover:bg-[#e6f7f1] dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              {calendarView === "MONTHS" ? (
                <div className="grid grid-cols-3 gap-2 py-2">
                  {[
                    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
                    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
                  ].map((label, idx) => {
                    const active = calendarMonth.getMonth() === idx;
                    return (
                      <button
                        key={label}
                        type="button"
                        onClick={() => {
                          setCalendarMonth((m) => new Date(m.getFullYear(), idx, 1));
                          setCalendarView("DAYS");
                        }}
                        className={`h-10 rounded-2xl text-xs font-bold transition cursor-pointer ${
                          active
                            ? "bg-[#0f2924] text-white dark:bg-emerald-500 dark:text-zinc-950"
                            : "bg-[#f8f7f4] text-[#0f2924] hover:bg-[#e6f7f1] dark:bg-zinc-800 dark:text-zinc-200"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              ) : calendarView === "YEARS" ? (
                <div className="grid max-h-60 grid-cols-4 gap-1.5 overflow-y-auto py-1 pr-1">
                  {Array.from({ length: 2060 - 2020 + 1 }, (_, i) => 2020 + i).map((yr) => {
                    const active = calendarMonth.getFullYear() === yr;
                    return (
                      <button
                        key={yr}
                        type="button"
                        onClick={() => {
                          setCalendarMonth((m) => new Date(yr, m.getMonth(), 1));
                          setCalendarView("DAYS");
                        }}
                        className={`h-9 rounded-xl text-xs font-bold tabular-nums transition cursor-pointer ${
                          active
                            ? "bg-[#0f2924] text-white dark:bg-emerald-500 dark:text-zinc-950"
                            : "bg-[#f8f7f4] text-[#0f2924] hover:bg-[#e6f7f1] dark:bg-zinc-800 dark:text-zinc-200"
                        }`}
                      >
                        {yr}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <>
                  {/* WEEKDAYS */}
                  <div className="mb-1.5 grid grid-cols-7 text-center text-[10px] font-bold uppercase text-slate-400">
                    {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => (
                      <span key={d}>{d}</span>
                    ))}
                  </div>

                  {/* DAYS GRID */}
                  <div className="grid grid-cols-7 gap-1">
                    {(() => {
                      const year = calendarMonth.getFullYear();
                      const month = calendarMonth.getMonth();
                      const firstDay = new Date(year, month, 1).getDay();
                      const daysInMonth = new Date(year, month + 1, 0).getDate();
                      const todayIso = new Date().toISOString().slice(0, 10);
                      const cells: React.ReactNode[] = [];
                      for (let i = 0; i < firstDay; i++) {
                        cells.push(<span key={`empty-${i}`} />);
                      }
                      for (let day = 1; day <= daysInMonth; day++) {
                        const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
                        const isSelected = expenseDate === iso;
                        const isToday = todayIso === iso;
                        cells.push(
                          <button
                            key={iso}
                            type="button"
                            onClick={() => {
                              setExpenseDate(iso);
                              setCalendarOpen(false);
                            }}
                            className={`flex h-9 w-full items-center justify-center rounded-full text-xs font-bold transition cursor-pointer ${
                              isSelected
                                ? "bg-[#0f2924] text-white dark:bg-emerald-500 dark:text-zinc-950"
                                : isToday
                                  ? "bg-[#e6f7f1] text-[#0f2924] dark:bg-emerald-950 dark:text-emerald-300"
                                  : "text-slate-700 hover:bg-slate-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
                            }`}
                          >
                            {day}
                          </button>,
                        );
                      }
                      return cells;
                    })()}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
