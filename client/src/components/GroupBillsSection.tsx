import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Car,
  CheckCircle2,
  ChevronDown,
  Clock,
  Film,
  HandCoins,
  Hotel,
  Lightbulb,
  Lock,
  Pencil,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Trash2,
  Utensils,
  Wifi,
  type LucideIcon,
} from "lucide-react";
import type { CompletedSettlementItem } from "./GroupSettlementSection";

export type SplitMethod = "EQUAL" | "EXACT" | "PERCENTAGE" | "SHARES";

export interface ExpenseAllocationItem {
  memberId: string;
  memberName: string;
  amount: number;
}

export interface GroupExpenseItem {
  id: string;
  title: string;
  category: string;
  paidById: string;
  paidByName: string;
  totalAmount: number;
  yourShare: number;
  payers: ExpenseAllocationItem[];
  splits: ExpenseAllocationItem[];
  splitType: SplitMethod;
  paymentMethod: string;
  date: string;
  createdAt?: string;
  timestamp?: number;
  notes?: string;
  isSettled: boolean;
  settledAt?: number;
  updatedAt?: string;
}

export interface DeletedExpenseItem {
  id: string;
  title: string;
  totalAmount: number;
  currency: string;
  deletedAt: string;
}

interface GroupBillsSectionProps {
  groupId: string;
  mobileTab: "SETTLE" | "EXPENSES" | "MEMBERS";
  currencyCode: string;
  currentUserMemberId?: string;
  expensesList: GroupExpenseItem[];
  filteredExpenses: GroupExpenseItem[];
  settlementsList: CompletedSettlementItem[];
  deletedExpenses?: DeletedExpenseItem[];
  expenseFilter: "ALL" | "PENDING" | "COMPLETED";
  expenseSort: "RECENT" | "AMOUNT_DESC" | "AMOUNT_ASC" | "MY_SHARE_DESC";
  searchExpense: string;
  activeFilterCount: number;
  nowMs: number;
  reopenWindowMs: number;
  recentlySettledIds: Record<string, boolean>;
  formatINR: (value: number, currency?: string) => string;
  onSearchChange: (value: string) => void;
  onOpenFilterModal: () => void;
  onResetFilters: () => void;
  onEditExpense: (expense: GroupExpenseItem) => void;
  onDeleteExpense?: (expense: GroupExpenseItem) => void;
  deletingExpenseId?: string | null;
  onToggleExpenseSettled: (expense: GroupExpenseItem) => void;
}

type UnifiedFeedEntry =
  | { kind: "BILL"; sortTime: number; sortAmount: number; expense: GroupExpenseItem }
  | { kind: "SETTLEMENT"; sortTime: number; sortAmount: number; settlement: CompletedSettlementItem }
  | { kind: "DELETED"; sortTime: number; sortAmount: number; deleted: DeletedExpenseItem };

const EXPENSE_CATEGORY_ICONS: Record<string, LucideIcon> = {
  Food: Utensils,
  Hotel,
  Transportation: Car,
  Shopping: ShoppingBag,
  Internet: Wifi,
  Electricity: Lightbulb,
  Entertainment: Film,
};

function parseTimestamp(value?: string | number): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (!value) return 0;
  const clean = String(value).trim().toLowerCase();
  if (clean === "just now") return Date.now();
  if (clean === "today") {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    return d.getTime();
  }
  if (clean === "yesterday") {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    d.setHours(12, 0, 0, 0);
    return d.getTime();
  }
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? parsed : 0;
}

function getReopenStatus(exp: GroupExpenseItem, nowMs: number, reopenWindowMs: number) {
  if (!exp.isSettled || !exp.settledAt) {
    return { canReopen: true, timeLeft: "24h" };
  }
  const elapsed = nowMs - exp.settledAt;
  if (elapsed >= reopenWindowMs) {
    return { canReopen: false, timeLeft: "" };
  }
  const minutesLeft = Math.max(1, Math.ceil((reopenWindowMs - elapsed) / 60000));
  const hoursLeft = Math.floor(minutesLeft / 60);
  const remainingMinutes = minutesLeft % 60;
  const timeLeft =
    hoursLeft > 0 ? `${hoursLeft}h ${remainingMinutes}m` : `${remainingMinutes}m`;
  return { canReopen: true, timeLeft };
}

export default function GroupBillsSection({
  groupId,
  mobileTab,
  currencyCode,
  currentUserMemberId,
  expensesList,
  filteredExpenses,
  settlementsList,
  deletedExpenses = [],
  expenseFilter,
  expenseSort,
  searchExpense,
  activeFilterCount,
  nowMs,
  reopenWindowMs,
  recentlySettledIds,
  formatINR,
  onSearchChange,
  onOpenFilterModal,
  onResetFilters,
  onEditExpense,
  onDeleteExpense,
  deletingExpenseId,
  onToggleExpenseSettled,
}: GroupBillsSectionProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [entryTypeFilter, setEntryTypeFilter] = useState<"ALL" | "BILLS" | "SETTLEMENTS">("ALL");
  const [searchOpen, setSearchOpen] = useState(false);

  // Hide completed settlements when "Unsettled" (PENDING) status filter is active
  const filteredSettlements = useMemo(() => {
    if (expenseFilter === "PENDING") return [];
    const q = searchExpense.trim().toLowerCase();
    if (!q) return settlementsList;
    return settlementsList.filter(
      (s) =>
        s.from.toLowerCase().includes(q) ||
        s.to.toLowerCase().includes(q) ||
        s.method.toLowerCase().includes(q) ||
        (s.referenceId && s.referenceId.toLowerCase().includes(q))
    );
  }, [settlementsList, expenseFilter, searchExpense]);

  const showBills = entryTypeFilter === "ALL" || entryTypeFilter === "BILLS";
  const showSettlements =
    expenseFilter !== "PENDING" &&
    (entryTypeFilter === "ALL" || entryTypeFilter === "SETTLEMENTS");

  // Unified chronological datetime-sorted feed of bills and settlements
  const unifiedFeed = useMemo<UnifiedFeedEntry[]>(() => {
    const entries: UnifiedFeedEntry[] = [];

    if (showBills) {
      filteredExpenses.forEach((expense) => {
        const sortTime =
          expense.timestamp ??
          (parseTimestamp(expense.createdAt) ||
            parseTimestamp(expense.date) ||
            parseTimestamp(expense.updatedAt));
        entries.push({
          kind: "BILL",
          sortTime,
          sortAmount: expense.totalAmount,
          expense,
        });
      });
    }

    if (showSettlements) {
      filteredSettlements.forEach((settlement) => {
        entries.push({
          kind: "SETTLEMENT",
          sortTime: parseTimestamp(settlement.completedAt),
          sortAmount: settlement.amount,
          settlement,
        });
      });
    }

    if (showBills && deletedExpenses.length > 0) {
      const q = searchExpense.trim().toLowerCase();
      deletedExpenses.forEach((del) => {
        if (q && !del.title.toLowerCase().includes(q)) return;
        entries.push({
          kind: "DELETED",
          sortTime: parseTimestamp(del.deletedAt),
          sortAmount: del.totalAmount,
          deleted: del,
        });
      });
    }

    return entries.sort((a, b) => {
      if (expenseSort === "AMOUNT_DESC") return b.sortAmount - a.sortAmount;
      if (expenseSort === "AMOUNT_ASC") return a.sortAmount - b.sortAmount;
      return b.sortTime - a.sortTime; // Default: newest datetime first
    });
  }, [showBills, showSettlements, filteredExpenses, filteredSettlements, deletedExpenses, searchExpense, expenseSort]);

  const visibleCount = unifiedFeed.length;

  return (
    <div
      className={`${
        mobileTab === "EXPENSES" ? "block" : "hidden"
      } space-y-2.5 lg:col-span-7 lg:block`}
    >
      <div className="bg-transparent p-0 sm:rounded-2xl sm:border sm:border-slate-200/80 sm:bg-white sm:p-4 dark:sm:border-zinc-800 dark:sm:bg-zinc-950">
        {/* Compact Header Row: Pills + Search Toggle + Filter */}
        <div className="flex items-center justify-between gap-2 pb-2">
          <div className="flex items-center gap-1 overflow-x-auto">
            {[
              { id: "ALL" as const, label: `All (${filteredExpenses.length + filteredSettlements.length})` },
              { id: "BILLS" as const, label: `Bills (${filteredExpenses.length})` },
              { id: "SETTLEMENTS" as const, label: `Settled (${filteredSettlements.length})` },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setEntryTypeFilter(pill.id)}
                className={`h-7 shrink-0 rounded-full px-2.5 text-[11px] font-bold transition cursor-pointer ${
                  entryTypeFilter === pill.id
                    ? "bg-purple-700 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-zinc-800 dark:text-zinc-300"
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {(activeFilterCount > 0 || searchExpense.trim() !== "" || entryTypeFilter !== "ALL") && (
              <button
                type="button"
                onClick={() => {
                  setEntryTypeFilter("ALL");
                  onResetFilters();
                }}
                title="Reset filters"
                className="flex h-8 w-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:text-zinc-400 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setSearchOpen((prev) => !prev);
                if (searchOpen) onSearchChange("");
              }}
              aria-label="Search group expenses"
              className={`flex h-8 w-8 items-center justify-center rounded-full transition cursor-pointer ${
                searchOpen || searchExpense
                  ? "bg-purple-50 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300"
                  : "text-slate-600 hover:bg-slate-100 dark:text-zinc-300"
              }`}
            >
              <Search className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onOpenFilterModal}
              aria-label="Filter expenses"
              className={`relative flex h-8 w-8 items-center justify-center rounded-full transition cursor-pointer ${
                activeFilterCount > 0
                  ? "bg-purple-50 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300"
                  : "text-slate-600 hover:bg-slate-100 dark:text-zinc-300"
              }`}
            >
              <SlidersHorizontal className="h-4 w-4" />
              {activeFilterCount > 0 && (
                <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-purple-700" />
              )}
            </button>
          </div>
        </div>

        {/* Collapsible Search */}
        {(searchOpen || searchExpense.trim() !== "") && (
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              autoFocus
              placeholder="Search bills, payers, or settlements..."
              value={searchExpense}
              onChange={(e) => onSearchChange(e.target.value)}
              className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pr-3 pl-8 text-xs font-medium text-slate-900 placeholder:text-slate-400 outline-none focus:border-purple-600 focus:bg-white dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </div>
        )}

        {/* Empty State vs Chronological Feed */}
        {visibleCount === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-slate-300 p-6 text-center dark:border-zinc-700">
            <Receipt className="mx-auto h-8 w-8 text-slate-400 dark:text-zinc-500" />
            <p className="mt-2 text-sm font-semibold text-slate-800 dark:text-zinc-200">
              {expensesList.length === 0 && settlementsList.length === 0
                ? "No transactions in this group yet"
                : "No transactions match your filter"}
            </p>
            {expensesList.length === 0 && settlementsList.length === 0 && (
              <Link
                to={`/expenses?groupId=${groupId}`}
                className="mt-3 inline-flex h-10 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white hover:bg-indigo-700"
              >
                <Plus className="h-4 w-4" />
                Add First Expense
              </Link>
            )}
          </div>
        ) : (
          <div className="mt-2 divide-y divide-slate-100 dark:divide-zinc-800/80">
            {unifiedFeed.map((item) => {
              if (item.kind === "DELETED") {
                const del = item.deleted;
                const parsedDate = new Date(del.deletedAt);
                const monthLabel = Number.isNaN(parsedDate.getTime())
                  ? ""
                  : parsedDate.toLocaleDateString("en-IN", { month: "short" });
                const dayLabel = Number.isNaN(parsedDate.getTime())
                  ? ""
                  : String(parsedDate.getDate()).padStart(2, "0");

                return (
                  <div
                    key={`deleted-${del.id}`}
                    className="flex items-center gap-3 py-3 opacity-75"
                  >
                    <div className="w-8 shrink-0 text-center leading-tight">
                      <p className="text-[10px] font-medium uppercase text-slate-400">{monthLabel}</p>
                      <p className="text-sm font-semibold text-slate-500">{dayLabel}</p>
                    </div>
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-400">
                      <Trash2 className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-500 line-through dark:text-zinc-400">
                        {del.title}
                      </p>
                      <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                        Deleted from group
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-bold tabular-nums text-slate-400 line-through">
                        {formatINR(del.totalAmount, del.currency || currencyCode)}
                      </p>
                    </div>
                  </div>
                );
              }

              if (item.kind === "SETTLEMENT") {
                const cs = item.settlement;
                const isFlashing = Boolean(recentlySettledIds[cs.id]);
                const parsedDate = new Date(cs.completedAt);
                const monthLabel = Number.isNaN(parsedDate.getTime())
                  ? ""
                  : parsedDate.toLocaleDateString("en-IN", { month: "short" });
                const dayLabel = Number.isNaN(parsedDate.getTime())
                  ? ""
                  : String(parsedDate.getDate()).padStart(2, "0");

                return (
                  <div
                    key={`settlement-${cs.id}`}
                    className={`flex items-center gap-3 py-3 ${
                      isFlashing ? "animate-settled-flash" : ""
                    }`}
                  >
                    <div className="w-8 shrink-0 text-center leading-tight">
                      <p className="text-[10px] font-medium uppercase text-slate-400">{monthLabel}</p>
                      <p className="text-sm font-semibold text-slate-600 dark:text-zinc-300">{dayLabel}</p>
                    </div>
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400">
                      <HandCoins className="h-4.5 w-4.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-slate-800 sm:text-sm dark:text-zinc-100">
                        {cs.fromId === currentUserMemberId ? "You" : cs.from} paid{" "}
                        {cs.toId === currentUserMemberId ? "You" : cs.to}{" "}
                        <span className="font-bold tabular-nums">{formatINR(cs.amount, currencyCode)}</span>
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {cs.method}{cs.referenceId ? ` · Ref ${cs.referenceId}` : ""}
                      </p>
                    </div>
                  </div>
                );
              }

              const exp = item.expense;
              const amountPaidByMe = exp.payers.reduce(
                (sum, payer) =>
                  sum + (payer.memberId === currentUserMemberId ? payer.amount : 0),
                0
              );
              const CategoryIcon = EXPENSE_CATEGORY_ICONS[exp.category] ?? Receipt;
              const netDiff = amountPaidByMe - exp.yourShare;
              const hasLent = netDiff > 0.009;
              const owes = netDiff < -0.009;
              const notInvolved = amountPaidByMe === 0 && exp.yourShare === 0;
              const isExpanded = expandedId === exp.id;
              const reopenInfo = getReopenStatus(exp, nowMs, reopenWindowMs);
              const isFlashing = Boolean(recentlySettledIds[exp.id]);
              const activeSplits = exp.splits.filter((s) => Number(s.amount) > 0.001);

              const parsedExpDate = new Date(exp.date || exp.createdAt || "");
              const expMonth = Number.isNaN(parsedExpDate.getTime())
                ? ""
                : parsedExpDate.toLocaleDateString("en-IN", { month: "short" });
              const expDay = Number.isNaN(parsedExpDate.getTime())
                ? ""
                : String(parsedExpDate.getDate()).padStart(2, "0");

              const settleActionLabel = hasLent
                ? "Mark as Received"
                : owes
                  ? "Mark as Paid"
                  : "Mark Settled";

              return (
                <div
                  key={`bill-${exp.id}`}
                  className={`py-2 ${isFlashing ? "animate-settled-flash" : ""}`}
                >
                  {/* CLEAN DATE-COLUMN ROW (MATCHING SCREENSHOT 2) */}
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : exp.id)}
                    aria-expanded={isExpanded}
                    className="flex w-full items-center gap-3 py-1.5 text-left cursor-pointer"
                  >
                    <div className="w-8 shrink-0 text-center leading-tight">
                      <p className="text-[10px] font-medium uppercase text-slate-400">{expMonth}</p>
                      <p className="text-sm font-semibold text-slate-600 dark:text-zinc-300">{expDay}</p>
                    </div>

                    <span
                      aria-hidden="true"
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-slate-50 text-slate-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
                    >
                      <CategoryIcon className="h-4.5 w-4.5 stroke-[1.7]" />
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <h3
                          className={`truncate text-sm font-semibold ${
                            exp.isSettled
                              ? "text-slate-400 line-through dark:text-zinc-500"
                              : "text-slate-900 dark:text-white"
                          }`}
                        >
                          {exp.title}
                        </h3>
                        {exp.isSettled && (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        )}
                      </div>
                      <p className="truncate text-xs text-slate-500 dark:text-zinc-400">
                        {notInvolved
                          ? "You are not involved"
                          : `${exp.paidById === currentUserMemberId ? "You" : exp.paidByName} paid ${formatINR(exp.totalAmount, currencyCode)}`}
                      </p>
                    </div>

                    {!notInvolved && (hasLent || owes) && (
                      <div className="shrink-0 text-right">
                        <p
                          className={`text-[10px] font-medium ${
                            hasLent
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-orange-600 dark:text-orange-400"
                          }`}
                        >
                          {hasLent ? "you lent" : "you owe"}
                        </p>
                        <p
                          className={`text-sm font-bold tabular-nums ${
                            exp.isSettled
                              ? "line-through text-slate-400 dark:text-zinc-500"
                              : hasLent
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-orange-600 dark:text-orange-400"
                          }`}
                        >
                          {formatINR(Math.abs(netDiff), currencyCode)}
                        </p>
                      </div>
                    )}
                  </button>

                  {/* Expanded Details Drawer */}
                  {isExpanded && (
                    <div className="space-y-3 border-t border-slate-200 bg-slate-50 p-3 sm:p-4 dark:border-zinc-800 dark:bg-zinc-950">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 dark:text-zinc-300">
                        <span>
                          Split: <strong className="text-slate-900 dark:text-white">{exp.splitType}</strong> • Via{" "}
                          <strong className="text-slate-900 dark:text-white">{exp.paymentMethod}</strong>
                        </span>
                        {exp.payers.length > 1 && (
                          <span>
                            Payers:{" "}
                            {exp.payers
                              .map(
                                (p) =>
                                  `${p.memberId === currentUserMemberId ? "You" : p.memberName} (${formatINR(p.amount, currencyCode)})`
                              )
                              .join(", ")}
                          </span>
                        )}
                      </div>

                      {exp.notes && (
                        <p className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs italic text-slate-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
                          &ldquo;{exp.notes}&rdquo;
                        </p>
                      )}

                      {activeSplits.length > 0 && (
                        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
                          <p className="mb-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                            Share Breakdown ({activeSplits.length})
                          </p>
                          <div className="divide-y divide-slate-100 dark:divide-zinc-800">
                            {activeSplits.map((split) => {
                              const isMe = split.memberId === currentUserMemberId;
                              return (
                                <div
                                  key={split.memberId}
                                  className="flex items-center justify-between py-1.5 text-xs sm:text-sm"
                                >
                                  <span
                                    className={
                                      isMe
                                        ? "font-bold text-indigo-600 dark:text-indigo-400"
                                        : "font-medium text-slate-800 dark:text-zinc-200"
                                    }
                                  >
                                    {isMe ? `${split.memberName} (You)` : split.memberName}
                                  </span>
                                  <span className="font-bold tabular-nums text-slate-900 dark:text-white">
                                    {formatINR(split.amount, currencyCode)}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* High-Contrast Action Buttons */}
                      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                        {onDeleteExpense && (
                          <button
                            type="button"
                            disabled={deletingExpenseId === exp.id}
                            onClick={() => onDeleteExpense(exp)}
                            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>{deletingExpenseId === exp.id ? "Deleting..." : "Delete"}</span>
                          </button>
                        )}
                        {!exp.isSettled ? (
                          <>
                            <button
                              type="button"
                              onClick={() => onEditExpense(exp)}
                              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-800 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleExpenseSettled(exp)}
                              className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold text-white shadow-xs transition cursor-pointer ${
                                hasLent
                                  ? "bg-indigo-600 hover:bg-indigo-700"
                                  : "bg-indigo-600 hover:bg-indigo-700"
                              }`}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {settleActionLabel}
                            </button>
                          </>
                        ) : reopenInfo.canReopen ? (
                          <button
                            type="button"
                            onClick={() => onToggleExpenseSettled(exp)}
                            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-100 px-3.5 text-xs font-bold text-amber-900 hover:bg-amber-200 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200 dark:hover:bg-amber-900 cursor-pointer"
                          >
                            <Clock className="h-3.5 w-3.5" />
                            Reopen ({reopenInfo.timeLeft} left)
                          </button>
                        ) : (
                          <span className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-100 px-3 text-xs font-semibold text-slate-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                            <Lock className="h-3.5 w-3.5" />
                            Locked after 24h
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
