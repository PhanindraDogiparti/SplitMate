import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  Banknote,
  BedDouble,
  Calendar,
  Car,
  Check,
  ChevronDown,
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
  Scale,
  ShoppingBag,
  SlidersHorizontal,
  Smartphone,
  Tag,
  UserCheck,
  Users,
  Utensils,
  Wallet,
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
  const [searchParams] = useSearchParams();
  const initialGroupId = searchParams.get("groupId") || "";

  const [groups, setGroups] = useState<GroupOption[]>([]);
  const [groupId, setGroupId] = useState(initialGroupId);
  const [loadingGroups, setLoadingGroups] = useState(true);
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

  // Split mode & secondary split-table screen toggle
  const [showSplitTable, setShowSplitTable] = useState(false);
  const [splitMethod, setSplitMethod] = useState<SplitMethod>("EQUAL");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [exactMap, setExactMap] = useState<Record<string, string>>({});
  const [percentMap, setPercentMap] = useState<Record<string, string>>({});
  const [sharesMap, setSharesMap] = useState<Record<string, string>>({});

  const fetchGroups = useCallback(async () => {
    setLoadingGroups(true);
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
        const chosen = mapped.find((g) => g.id === initialGroupId) || mapped[0];
        setGroupId(chosen.id);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to load your groups.",
      );
    } finally {
      setLoadingGroups(false);
    }
  }, [initialGroupId]);

  useEffect(() => {
    void fetchGroups();
  }, [fetchGroups]);

  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === groupId) || groups[0] || { id: "", name: "", members: [] },
    [groups, groupId],
  );

  // Reset member defaults whenever group changes
  useEffect(() => {
    const members = selectedGroup.members;
    if (members.length === 0) return;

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
  }, [selectedGroup]);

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
        hint: totalPaise <= 0 ? "Enter an amount above â‚¹0" : "No members in group",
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
      const res = await fetch(`${API_BASE_URL}/api/v1/groups/${selectedGroup.id}/expenses`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          title: title.trim(),
          amount: totalPaise / 100,
          category,
          paymentMethod,
          date: expenseDate,
          splitType: splitMethod,
          paidByMemberId: paidById,
          splits: splitCheck.rows.map((r) => ({ memberId: r.id, amount: r.owed })),
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.message || "Failed to save expense.");

      window.dispatchEvent(new Event("splitmate:expenses-updated"));
      window.dispatchEvent(new Event("splitmate:notifications-refresh"));
      navigate(`/groups/${selectedGroup.id}`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to save expense.");
    } finally {
      setSubmitting(false);
    }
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
            className="rounded-full bg-purple-700 px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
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

          {/* 4 SPLIT MODE CARDS */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = splitMethod === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSplitMethod(tab.id)}
                  className={`flex items-center gap-2.5 rounded-2xl border p-3 text-left transition cursor-pointer sm:flex-col sm:items-center sm:text-center ${
                    active
                      ? "border-purple-600 bg-purple-50/80 text-purple-800 shadow-2xs dark:border-purple-500 dark:bg-purple-950/50 dark:text-purple-200"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
                  }`}
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                      active
                        ? "bg-purple-700 text-white"
                        : "bg-slate-100 text-slate-500 dark:bg-zinc-800 dark:text-zinc-400"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold leading-tight">{tab.label}</p>
                    <p className="text-[10px] opacity-75">{tab.sub}</p>
                  </div>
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
                        className="h-4 w-4 rounded accent-purple-700 cursor-pointer"
                      />
                    )}
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-purple-100 text-xs font-bold text-purple-700 dark:bg-purple-950 dark:text-purple-300">
                      {member.name.charAt(0).toUpperCase()}
                    </div>
                    <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                      {member.name}
                    </span>
                  </div>

                  {splitMethod === "EQUAL" ? (
                    <span className="text-sm font-bold tabular-nums text-slate-700 dark:text-zinc-200">
                      {formatINR(member.owed)}
                    </span>
                  ) : splitMethod === "EXACT" ? (
                    <div className="flex items-center gap-1">
                      <span className="text-xs text-slate-400">â‚¹</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="0.00"
                        value={exactMap[member.id] ?? ""}
                        onChange={(e) =>
                          setExactMap((prev) => ({
                            ...prev,
                            [member.id]: sanitizeDecimal(e.target.value),
                          }))
                        }
                        className="h-9 w-24 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-right text-sm font-bold tabular-nums outline-none focus:border-purple-600 dark:border-zinc-700 dark:bg-zinc-950"
                      />
                    </div>
                  ) : splitMethod === "PERCENTAGE" ? (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-400 tabular-nums">
                        {formatINR(member.owed)}
                      </span>
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={percentMap[member.id] ?? ""}
                          onChange={(e) =>
                            setPercentMap((prev) => ({
                              ...prev,
                              [member.id]: sanitizeDecimal(e.target.value),
                            }))
                          }
                          className="h-9 w-16 rounded-lg border border-slate-200 bg-slate-50 px-2 text-right text-sm font-bold tabular-nums outline-none focus:border-purple-600 dark:border-zinc-700 dark:bg-zinc-950"
                        />
                        <span className="text-xs font-bold text-slate-400">%</span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-400 tabular-nums">
                        {formatINR(member.owed)}
                      </span>
                      <div className="flex items-center gap-1">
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
                          className="h-9 w-16 rounded-lg border border-slate-200 bg-slate-50 px-2 text-right text-sm font-bold tabular-nums outline-none focus:border-purple-600 dark:border-zinc-700 dark:bg-zinc-950"
                        />
                        <span className="text-xs font-bold text-slate-400">x</span>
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
            className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-purple-700 text-sm font-bold text-white hover:bg-purple-800 cursor-pointer"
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
    <AppLayout title="Add expense">
      <div className="w-full pb-16">
        {loadingGroups ? (
          <div className="flex items-center justify-center py-16 text-sm text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-purple-700" />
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
              className="mt-4 rounded-full bg-purple-700 px-5 py-2 text-xs font-bold text-white cursor-pointer"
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

            {/* HERO AMOUNT & GROUP CARD */}
            <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-2xs sm:p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  <FolderKanban className="h-3.5 w-3.5 text-purple-600 dark:text-purple-400" />
                  Group
                </span>
                <div className="relative">
                  <select
                    value={selectedGroup.id}
                    onChange={(e) => setGroupId(e.target.value)}
                    className="h-8 appearance-none rounded-full bg-purple-50 pr-7 pl-3.5 text-xs font-bold text-purple-800 outline-none dark:bg-purple-950/60 dark:text-purple-200 cursor-pointer"
                  >
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-purple-700" />
                </div>
              </div>

              <div className="mt-4 rounded-2xl bg-gradient-to-br from-purple-50 via-purple-50/70 to-indigo-50/50 px-4 py-4 text-center dark:from-purple-950/30 dark:via-purple-950/20 dark:to-indigo-950/20">
                <p className="inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold text-purple-700/80 dark:text-purple-300/80">
                  <Receipt className="h-3.5 w-3.5" />
                  Total Amount
                </p>
                <div className="mt-1 flex items-center justify-center gap-1">
                  <span className="font-display text-2xl font-extrabold text-purple-700 dark:text-purple-400">
                    ₹
                  </span>
                  <input
                    type="text"
                    required
                    inputMode="decimal"
                    placeholder="0.00"
                    value={amountInput}
                    onChange={(e) => setAmountInput(sanitizeDecimal(e.target.value))}
                    className="w-40 bg-transparent text-center font-display text-4xl font-extrabold tabular-nums text-slate-900 placeholder:text-slate-300 outline-none dark:text-white dark:placeholder:text-zinc-700"
                  />
                </div>
              </div>

              {/* DESCRIPTION */}
              <div className="mt-4 flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5 focus-within:border-purple-600 focus-within:bg-white dark:border-zinc-800 dark:bg-zinc-950 dark:focus-within:bg-zinc-900">
                <FileText className="h-4 w-4 shrink-0 text-slate-400" />
                <input
                  type="text"
                  required
                  placeholder="What is this expense for? (e.g. Dinner, Cab)"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full bg-transparent text-sm font-semibold text-slate-900 placeholder:text-slate-400 outline-none dark:text-white"
                />
              </div>

              {/* CLEAN SPACED CHIPS: DATE, CATEGORY, PAYMENT */}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label className="relative inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200 cursor-pointer">
                  <Calendar className="h-3.5 w-3.5 text-purple-700 dark:text-purple-400" />
                  <span>{formatFriendlyDate(expenseDate)}</span>
                  <input
                    type="date"
                    value={expenseDate}
                    onChange={(e) => setExpenseDate(e.target.value)}
                    className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
                  />
                </label>

                <div className="relative inline-flex items-center">
                  {React.createElement(CATEGORY_ICONS[category] || Tag, {
                    className: "pointer-events-none absolute left-3 h-3.5 w-3.5 text-purple-700 dark:text-purple-400",
                  })}
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    aria-label="Category"
                    className="h-9 appearance-none rounded-full border border-slate-200 bg-white pr-7 pl-8 text-xs font-semibold text-slate-700 outline-none hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200 cursor-pointer"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2.5 h-3 w-3 text-slate-400" />
                </div>

                <div className="relative inline-flex items-center">
                  {React.createElement(PAYMENT_ICONS[paymentMethod] || CreditCard, {
                    className: "pointer-events-none absolute left-3 h-3.5 w-3.5 text-purple-700 dark:text-purple-400",
                  })}
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    aria-label="Payment method"
                    className="h-9 appearance-none rounded-full border border-slate-200 bg-white pr-7 pl-8 text-xs font-semibold text-slate-700 outline-none hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200 cursor-pointer"
                  >
                    <option value="UPI">UPI</option>
                    <option value="CASH">Cash</option>
                    <option value="CARD">Card</option>
                    <option value="BANK">Bank</option>
                    <option value="OTHER">Other</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2.5 h-3 w-3 text-slate-400" />
                </div>
              </div>
            </div>

            {/* PAYER & SPLIT CARD (ONE LINE) */}
            <div className="rounded-3xl border border-slate-200/80 bg-white p-3.5 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex flex-wrap items-center justify-between gap-3">
                {/* PAID BY */}
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-400">
                    <UserCheck className="h-3.5 w-3.5" />
                  </span>
                  <span className="text-xs font-semibold text-slate-500 dark:text-zinc-400">
                    Paid by
                  </span>
                  <div className="relative">
                    <select
                      value={paidById}
                      onChange={(e) => setPaidById(e.target.value)}
                      className="h-8 appearance-none rounded-full bg-slate-100 pr-7 pl-3 text-xs font-bold text-slate-900 outline-none dark:bg-zinc-800 dark:text-white cursor-pointer"
                    >
                      {selectedGroup.members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-3 w-3 -translate-y-1/2 text-slate-500" />
                  </div>
                </div>

                {/* SPLIT BY */}
                <button
                  type="button"
                  onClick={() => setShowSplitTable(true)}
                  className="inline-flex items-center gap-2 rounded-full bg-purple-50 px-3 py-1.5 text-xs font-bold text-purple-700 transition hover:bg-purple-100 dark:bg-purple-950/60 dark:text-purple-300 cursor-pointer"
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
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-400">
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
                  <button
                    type="button"
                    onClick={() => setShowSplitTable(true)}
                    className="rounded-full bg-purple-50 px-3 py-1 text-xs font-bold text-purple-700 hover:bg-purple-100 dark:bg-purple-950/60 dark:text-purple-300 cursor-pointer"
                  >
                    Customize
                  </button>
                </div>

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
              className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-purple-700 text-sm font-bold text-white shadow-sm transition hover:bg-purple-800 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-4 w-4" />
              )}
              <span>
                {submitting
                  ? "Saving..."
                  : `Save Expense (${paidByMember ? paidByMember.name : "You"})`}
              </span>
            </button>
            </div>
          </form>
        )}
      </div>
    </AppLayout>
  );
}
