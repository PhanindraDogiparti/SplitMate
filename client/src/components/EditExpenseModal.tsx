import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Car,
  Check,
  Divide,
  FileText,
  Film,
  Hotel,
  Loader2,
  Percent,
  Receipt,
  Scale,
  ShoppingBag,
  Utensils,
  X,
} from "lucide-react";

const API_BASE_URL = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

export interface ExpenseAllocation {
  memberId: string;
  memberName: string;
  amount: number;
}

export interface EditableExpense {
  id: string;
  title: string;
  category: string;
  totalAmount: number;
  splitType: string;
  paymentMethod: string;
  date: string;
  notes?: string;
  paidById: string;
  payers: ExpenseAllocation[];
  splits: ExpenseAllocation[];
}

interface GroupMember {
  id: string;
  name: string;
}

interface EditExpenseModalProps {
  open: boolean;
  groupId: string;
  expense: EditableExpense;
  members: GroupMember[];
  currencyCode: string;
  onClose: () => void;
  onUpdated: () => Promise<void>;
}

interface SplitRowState {
  memberId: string;
  included: boolean;
  amount: string;
  percent: string;
  shares: string;
}

const CATEGORIES = [
  { id: "Food", label: "Food", icon: Utensils },
  { id: "Transportation", label: "Travel", icon: Car },
  { id: "Shopping", label: "Shop", icon: ShoppingBag },
  { id: "Hotel", label: "Stay", icon: Hotel },
  { id: "Entertainment", label: "Fun", icon: Film },
  { id: "Other", label: "Other", icon: Receipt },
] as const;

function toCents(value: string | number): number {
  const num = Number(value);
  return Number.isFinite(num) ? Math.round(num * 100) : 0;
}

function dividePaise(totalPaise: number, weights: number[]): number[] {
  if (totalPaise <= 0 || weights.length === 0) return weights.map(() => 0);
  const sumWeights = weights.reduce((a, b) => a + b, 0);
  if (sumWeights <= 0) return weights.map(() => 0);

  const raw = weights.map((w) => Math.floor((totalPaise * w) / sumWeights));
  let rem = totalPaise - raw.reduce((a, b) => a + b, 0);
  return raw.map((val) => {
    const extra = rem > 0 ? 1 : 0;
    if (rem > 0) rem -= 1;
    return val + extra;
  });
}

function applySplits(
  nextCents: number,
  mode: string,
  rows: SplitRowState[],
): SplitRowState[] {
  const activeIndices = rows
    .map((r, i) => (r.included ? i : -1))
    .filter((i) => i >= 0);

  if (activeIndices.length === 0 || nextCents <= 0) {
    return rows.map((r) => ({ ...r, amount: "0.00" }));
  }

  if (mode === "EXACT") {
    return rows.map((r) => ({ ...r, amount: r.included ? r.amount : "0.00" }));
  }

  const weights = activeIndices.map((idx) => {
    const r = rows[idx];
    if (mode === "PERCENTAGE") return Math.max(0, Number(r.percent) || 0);
    if (mode === "SHARES") return Math.max(0, Number(r.shares) || 0);
    return 1;
  });

  const allocated = dividePaise(nextCents, weights);
  const mapByIndex = new Map<number, number>();
  activeIndices.forEach((rowIdx, pos) => {
    mapByIndex.set(rowIdx, allocated[pos]);
  });

  return rows.map((r, idx) => ({
    ...r,
    amount: r.included ? ((mapByIndex.get(idx) ?? 0) / 100).toFixed(2) : "0.00",
  }));
}

function initSplits(expense: EditableExpense, members: GroupMember[]): SplitRowState[] {
  const totalAmount = Number(expense.totalAmount) || 0;
  const hasExisting = members.some((m) =>
    expense.splits.some((s) => s.memberId === m.id && Number(s.amount) > 0),
  );
  const includedCount = hasExisting
    ? Math.max(
        1,
        members.filter((m) => {
          const found = expense.splits.find((s) => s.memberId === m.id);
          return found && Number(found.amount) > 0;
        }).length,
      )
    : members.length;

  const equalParts = dividePaise(
    toCents(totalAmount),
    Array.from({ length: includedCount }, () => 1),
  );
  let eqIdx = 0;

  return members.map((m) => {
    const found = expense.splits.find((s) => s.memberId === m.id);
    const existingAmt = found ? Number(found.amount) : 0;
    const included = hasExisting ? existingAmt > 0 : true;
    const amt = included
      ? existingAmt > 0
        ? existingAmt.toFixed(2)
        : ((equalParts[eqIdx++] ?? 0) / 100).toFixed(2)
      : "0.00";

    return {
      memberId: m.id,
      included,
      amount: amt,
      percent: included && totalAmount > 0 ? ((Number(amt) / totalAmount) * 100).toFixed(1) : "0",
      shares: included ? "1" : "0",
    };
  });
}

function initPayerId(expense: EditableExpense, members: GroupMember[]): string {
  return expense.paidById || expense.payers[0]?.memberId || members[0]?.id || "";
}

function toDateInput(value: string): string {
  const d = value.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : new Date().toISOString().slice(0, 10);
}

function formatFriendlyDate(dateStr: string): string {
  if (!dateStr) return "Today";
  const today = new Date().toISOString().split("T")[0];
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().split("T")[0];
  if (dateStr === today) return "Today";
  if (dateStr === yesterday) return "Yesterday";
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function getAuthHeaders(): HeadersInit {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const token = localStorage.getItem("splitmate_token");
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

export default function EditExpenseModal({
  open,
  groupId,
  expense,
  members,
  currencyCode,
  onClose,
  onUpdated,
}: EditExpenseModalProps) {
  const navigate = useNavigate();
  const [title, setTitle] = useState(expense.title);
  const [amount, setAmount] = useState(Number(expense.totalAmount).toFixed(2));
  const [category, setCategory] = useState(expense.category);
  const [splitType, setSplitType] = useState(String(expense.splitType || "EQUAL").toUpperCase());
  const [paymentMethod, setPaymentMethod] = useState(expense.paymentMethod);
  const [date, setDate] = useState(toDateInput(expense.date));
  const [notes, setNotes] = useState(expense.notes || "");
  const [payerId, setPayerId] = useState(() => initPayerId(expense, members));
  const [splitRows, setSplitRows] = useState<SplitRowState[]>(() => initSplits(expense, members));
  const [showSplitTable, setShowSplitTable] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle(expense.title);
    setAmount(Number(expense.totalAmount).toFixed(2));
    setCategory(expense.category);
    setSplitType(String(expense.splitType || "EQUAL").toUpperCase());
    setPaymentMethod(expense.paymentMethod);
    setDate(toDateInput(expense.date));
    setNotes(expense.notes || "");
    setPayerId(initPayerId(expense, members));
    setSplitRows(initSplits(expense, members));
    setShowSplitTable(false);
    setError(null);
  }, [expense, members, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const totalCents = toCents(amount);
  const splitTotalCents = splitRows.reduce(
    (s, r) => (r.included ? s + toCents(r.amount) : s),
    0,
  );

  const payersMatch = totalCents > 0 && members.some((member) => member.id === payerId);
  const splitsMatch = totalCents > 0 && Math.abs(splitTotalCents - totalCents) <= 1;
  const canSave = Boolean(title.trim()) && payersMatch && splitsMatch && !saving;
  const sym = currencyCode === "INR" ? "₹" : currencyCode;

  function onAmountChange(val: string) {
    setAmount(val);
    const cents = toCents(val);
    setSplitRows((prev) => applySplits(cents, splitType, prev));
  }

  function onSplitTypeChange(nextType: string) {
    const mode = nextType.toUpperCase();
    setSplitType(mode);
    setSplitRows((prev) => applySplits(totalCents, mode, prev));
  }

  function onToggleMember(memberId: string) {
    setSplitRows((prev) => {
      const next = prev.map((r) => {
        if (r.memberId !== memberId) return r;
        const included = !r.included;
        return {
          ...r,
          included,
          shares: included ? (Number(r.shares) > 0 ? r.shares : "1") : "0",
          amount: included ? r.amount : "0.00",
        };
      });
      return applySplits(totalCents, splitType, next);
    });
  }

  function onSplitInput(memberId: string, field: "amount" | "percent" | "shares", val: string) {
    setSplitRows((prev) => {
      const updated = prev.map((r) => (r.memberId === memberId ? { ...r, [field]: val } : r));
      if (field === "percent" && splitType === "PERCENTAGE") {
        return applySplits(totalCents, "PERCENTAGE", updated);
      }
      if (field === "shares" && splitType === "SHARES") {
        return applySplits(totalCents, "SHARES", updated);
      }
      return updated;
    });
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canSave) return;
    setSaving(true);
    setError(null);

    try {
      const res = await fetch(
        `${API_BASE_URL}/api/v1/groups/${encodeURIComponent(groupId)}/expenses/${encodeURIComponent(expense.id)}`,
        {
          method: "PATCH",
          headers: getAuthHeaders(),
          body: JSON.stringify({
            title: title.trim(),
            amount: Number(amount),
            category: category.trim() || "Other",
            paidByMemberId: payerId,
            splitType,
            paymentMethod,
            date,
            notes: notes.trim(),
            splits: splitRows.map((r) => ({
              memberId: r.memberId,
              amount: r.included ? Number(r.amount || 0) : 0,
            })),
          }),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Unable to update this expense.");
      window.dispatchEvent(new Event("splitmate:expenses-updated"));
      window.dispatchEvent(new Event("splitmate:notifications-refresh"));
      onClose();
      navigate(`/groups/${encodeURIComponent(groupId)}`, { replace: true });
      void onUpdated().catch((refreshError) => {
        console.error("Expense saved, but group details could not be refreshed:", refreshError);
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update this expense.");
    } finally {
      setSaving(false);
    }
  }

  const includedCount = splitRows.filter((r) => r.included).length;
  const splitLabel =
    splitType === "EQUAL"
      ? includedCount === members.length
        ? "equally"
        : `equally (${includedCount})`
      : splitType === "EXACT"
        ? "by exact amounts"
        : splitType === "PERCENTAGE"
          ? "by percentage"
          : "by shares";

  const splitTabs = [
    { id: "EQUAL", label: "Equally", icon: Divide },
    { id: "EXACT", label: "Exact", icon: Receipt },
    { id: "PERCENTAGE", label: "Percent", icon: Percent },
    { id: "SHARES", label: "Shares", icon: Scale },
  ];

  const remainingCents = totalCents - splitTotalCents;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-4"
      role="presentation"
      onMouseDown={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-expense-title"
        onMouseDown={(e) => e.stopPropagation()}
        className="max-h-[92dvh] w-full max-w-lg overflow-hidden rounded-t-3xl border border-slate-200/80 bg-[#fffdf9] shadow-2xl sm:rounded-3xl dark:border-zinc-800 dark:bg-zinc-950"
      >
        <header className="flex items-center justify-between bg-[#1c3238] px-4 py-3.5 text-white">
          {showSplitTable ? (
            <button
              type="button"
              onClick={() => setShowSplitTable(false)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-200 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back</span>
            </button>
          ) : (
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 text-emerald-300">
                <Receipt className="h-4 w-4" />
              </span>
              <h2 id="edit-expense-title" className="font-display text-base font-bold text-white">
                Edit expense
              </h2>
            </div>
          )}

          {showSplitTable ? (
            <button
              type="button"
              onClick={() => setShowSplitTable(false)}
              className="rounded-full bg-emerald-400 px-3.5 py-1.5 text-xs font-bold text-[#0f2924] cursor-pointer"
            >
              Done
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-8 w-8 items-center justify-center rounded-full text-emerald-100/80 hover:bg-white/10 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </header>

        {showSplitTable ? (
          <div className="max-h-[calc(92dvh-4rem)] space-y-4 overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-slate-500">Adjust split</span>
              <span className={splitsMatch ? "text-emerald-600" : "text-orange-600"}>
                {splitsMatch
                  ? "Balanced"
                  : `${remainingCents > 0 ? "Remaining" : "Over by"} ${sym}${(Math.abs(remainingCents) / 100).toFixed(2)}`}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1.5 rounded-2xl bg-[#f1f5f9] p-1 dark:bg-zinc-900">
              {splitTabs.map((tab) => {
                const TabIcon = tab.icon;
                const active = splitType === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onSplitTypeChange(tab.id)}
                    className={`flex flex-col items-center gap-0.5 rounded-xl py-2 text-[11px] font-bold transition cursor-pointer ${
                      active
                        ? "bg-[#0f2924] text-white shadow-2xs dark:bg-emerald-500 dark:text-zinc-950"
                        : "text-slate-600 dark:text-zinc-400"
                    }`}
                  >
                    <TabIcon className="h-3.5 w-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
              {splitRows.map((row) => {
                const member = members.find((m) => m.id === row.memberId);
                const name = member?.name || "Member";
                return (
                  <div key={row.memberId} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      {splitType === "EQUAL" && (
                        <input
                          type="checkbox"
                          checked={row.included}
                          onChange={() => onToggleMember(row.memberId)}
                          className="h-4 w-4 rounded accent-[#0f2924] dark:accent-emerald-500 cursor-pointer"
                        />
                      )}
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#e6f7f1] text-xs font-bold text-[#0f2924] dark:bg-emerald-950 dark:text-emerald-300">
                        {name.charAt(0).toUpperCase()}
                      </span>
                      <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {name}
                      </span>
                    </div>

                    {splitType === "EQUAL" ? (
                      <span className="text-sm font-bold tabular-nums text-slate-700 dark:text-zinc-200">
                        {sym}{row.amount}
                      </span>
                    ) : splitType === "EXACT" ? (
                      <input
                        type="text"
                        inputMode="decimal"
                        value={row.included ? row.amount : "0.00"}
                        onChange={(e) => onSplitInput(row.memberId, "amount", e.target.value)}
                        className="h-9 w-24 rounded-xl bg-[#e6f7f1]/70 px-2.5 text-right text-sm font-bold tabular-nums text-[#0f2924] outline-none focus:ring-2 focus:ring-emerald-400/50 dark:bg-zinc-800 dark:text-white"
                      />
                    ) : splitType === "PERCENTAGE" ? (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-400 tabular-nums">{sym}{row.amount}</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={row.percent}
                          onChange={(e) => onSplitInput(row.memberId, "percent", e.target.value)}
                          className="h-9 w-16 rounded-xl bg-[#e6f7f1]/70 px-2 text-right text-sm font-bold tabular-nums text-[#0f2924] outline-none focus:ring-2 focus:ring-emerald-400/50 dark:bg-zinc-800 dark:text-white"
                        />
                        <span className="text-xs text-slate-400">%</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-400 tabular-nums">{sym}{row.amount}</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={row.shares}
                          onChange={(e) => onSplitInput(row.memberId, "shares", e.target.value)}
                          className="h-9 w-16 rounded-xl bg-[#e6f7f1]/70 px-2 text-right text-sm font-bold tabular-nums text-[#0f2924] outline-none focus:ring-2 focus:ring-emerald-400/50 dark:bg-zinc-800 dark:text-white"
                        />
                        <span className="text-xs text-slate-400">x</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setShowSplitTable(false)}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#0f2924] dark:bg-emerald-500 dark:text-zinc-950 text-sm font-bold text-white cursor-pointer"
            >
              <Check className="h-4 w-4" />
              Apply split
            </button>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="max-h-[calc(92dvh-4rem)] space-y-4 overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
          >
            {error && (
              <div className="flex items-center gap-2 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* CATEGORY ICON CHIPS */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {CATEGORIES.map((cat) => {
                const CatIcon = cat.icon;
                const active = category === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      active
                        ? "bg-[#0f2924] dark:bg-emerald-500 dark:text-zinc-950 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-zinc-900 dark:text-zinc-300"
                    }`}
                  >
                    <CatIcon className="h-3.5 w-3.5" />
                    <span>{cat.label}</span>
                  </button>
                );
              })}
            </div>

            {/* DESCRIPTION & AMOUNT */}
            <div className="space-y-3">
              <div className="flex items-center gap-3 border-b border-slate-200 pb-2 dark:border-zinc-800">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-zinc-900 dark:text-zinc-300">
                  <FileText className="h-4 w-4" />
                </span>
                <input
                  id="edit-exp-title"
                  required
                  maxLength={160}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Description"
                  className="w-full bg-transparent py-1 text-base font-semibold text-slate-900 outline-none dark:text-white"
                />
              </div>

              <div className="flex items-center gap-3 border-b border-slate-200 pb-2.5 dark:border-zinc-800">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#e6f7f1] font-display text-base font-extrabold text-[#0f2924] dark:bg-emerald-950/60 dark:text-emerald-300">
                  {sym}
                </span>
                <input
                  id="edit-exp-amount"
                  required
                  type="text"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => onAmountChange(e.target.value)}
                  className="w-full bg-transparent font-display text-3xl font-extrabold tabular-nums text-[#0f2924] outline-none dark:text-white"
                />
              </div>
            </div>

            {/* PAID BY & SPLIT PILL (SINGLE LINE) */}
            <div className="flex flex-nowrap items-center justify-between gap-2 rounded-2xl bg-[#f8f7f4] px-3 py-2.5 text-xs text-slate-600 dark:bg-zinc-900 dark:text-zinc-300">
              <div className="flex min-w-0 items-center gap-1.5">
                <span className="shrink-0 font-medium">Paid</span>
                <select
                  value={payerId}
                  onChange={(e) => setPayerId(e.target.value)}
                  className="max-w-[120px] truncate rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-bold text-[#0f2924] outline-none dark:border-zinc-700 dark:bg-zinc-800 dark:text-white cursor-pointer"
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => setShowSplitTable(true)}
                className="shrink-0 rounded-lg border border-emerald-200 bg-[#e6f7f1] px-2.5 py-1 text-xs font-bold text-[#0f2924] transition hover:brightness-95 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 cursor-pointer"
              >
                Split: {splitLabel}
              </button>
            </div>

            {/* CLEAN CALENDAR DATE CHIP + PAYMENT METHOD */}
            <div className="flex items-center justify-between gap-2">
              <label className="relative inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0f2924] hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 cursor-pointer">
                <Calendar className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                <span>{formatFriendlyDate(date)}</span>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
                />
              </label>

              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="h-9 rounded-full border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 cursor-pointer"
              >
                <option value="UPI">UPI</option>
                <option value="CASH">Cash</option>
                <option value="CARD">Card</option>
                <option value="BANK">Bank</option>
                <option value="OTHER">Other</option>
              </select>
            </div>

            {!splitsMatch && totalCents > 0 && (
              <p className="text-center text-xs font-semibold text-orange-600">
                Split doesn&apos;t match total — tap &ldquo;{splitLabel}&rdquo; to adjust
              </p>
            )}

            <button
              type="submit"
              disabled={!canSave}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#0f2924] dark:bg-emerald-500 dark:text-zinc-950 text-sm font-bold text-white shadow-md transition hover:brightness-110 disabled:opacity-50 cursor-pointer"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              <span>{saving ? "Saving..." : "Save changes"}</span>
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
