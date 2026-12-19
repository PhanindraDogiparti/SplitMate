import React, { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Car,
  CheckCircle2,
  CreditCard,
  Divide,
  FileText,
  Film,
  Hotel,
  Lightbulb,
  Loader2,
  Receipt,
  ShoppingBag,
  Trash2,
  UserCheck,
  Users,
  Utensils,
  Wifi,
  type LucideIcon,
} from "lucide-react";
import AppLayout from "../components/AppLayout";
import type { GroupExpenseItem } from "../components/GroupBillsSection";

const API_BASE_URL = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  Food: Utensils,
  Hotel,
  Transportation: Car,
  Shopping: ShoppingBag,
  Utilities: Lightbulb,
  Entertainment: Film,
  Internet: Wifi,
  Other: Receipt,
};

function formatCurrency(value: number, currency = "INR"): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function getAuthHeaders(): HeadersInit {
  const token = localStorage.getItem("splitmate_token");
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

interface LocationState {
  expense?: GroupExpenseItem;
  groupId?: string;
  currencyCode?: string;
  currentUserMemberId?: string;
}

export default function ExpenseDetailPage() {
  const { expenseId } = useParams<{ expenseId: string }>();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();

  const state = (location.state as LocationState | null) ?? {};
  const groupId = state.groupId || searchParams.get("groupId") || "";

  const [expense, setExpense] = useState<GroupExpenseItem | null>(state.expense ?? null);
  const [currencyCode, setCurrencyCode] = useState<string>(state.currencyCode || "INR");
  const [currentUserMemberId, setCurrentUserMemberId] = useState<string | undefined>(
    state.currentUserMemberId,
  );
  const [loading, setLoading] = useState(!state.expense && Boolean(groupId));
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (expense || !groupId || !expenseId) return;

    let cancelled = false;
    async function loadFromGroup() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`${API_BASE_URL}/api/v1/groups/${encodeURIComponent(groupId)}`, {
          headers: getAuthHeaders(),
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(payload.message || "Failed to load expense details.");
        const rawGroup = (payload.data ?? payload.group ?? payload) as Record<string, unknown>;
        const rawExpenses = Array.isArray(rawGroup.expenses) ? rawGroup.expenses : [];
        const match = rawExpenses.find(
          (e: Record<string, unknown>) => String(e.id ?? e._id) === expenseId,
        ) as Record<string, unknown> | undefined;

        if (!match) throw new Error("Expense not found in this group.");
        if (cancelled) return;

        setCurrencyCode(String(rawGroup.currency ?? "INR"));
        const rawMembers = Array.isArray(rawGroup.members) ? rawGroup.members : [];
        const me = rawMembers.find(
          (m: Record<string, unknown>) => m.isCurrentUser === true,
        ) as Record<string, unknown> | undefined;
        if (me) setCurrentUserMemberId(String(me.id ?? me.userId ?? ""));

        const payersRaw = Array.isArray(match.payers) ? match.payers : [];
        const splitsRaw = Array.isArray(match.splits) ? match.splits : [];

        setExpense({
          id: String(match.id ?? match._id),
          title: String(match.title ?? "Expense"),
          category: String(match.category ?? "Other"),
          paidById: String(match.paidByMemberId ?? match.paidById ?? ""),
          paidByName: String(match.paidByName ?? "Member"),
          totalAmount: Number(match.amount ?? match.totalAmount ?? 0),
          yourShare: Number(match.yourShare ?? 0),
          payers: payersRaw.map((p: Record<string, unknown>) => ({
            memberId: String(p.memberId ?? p.id ?? ""),
            memberName: String(p.memberName ?? p.name ?? "Member"),
            amount: Number(p.amount ?? 0),
          })),
          splits: splitsRaw.map((s: Record<string, unknown>) => ({
            memberId: String(s.memberId ?? s.id ?? ""),
            memberName: String(s.memberName ?? s.name ?? "Member"),
            amount: Number(s.amount ?? 0),
          })),
          splitType: (String(match.splitType ?? "EQUAL").toUpperCase() as GroupExpenseItem["splitType"]),
          paymentMethod: String(match.paymentMethod ?? "OTHER"),
          date: String(match.expenseDate ?? match.date ?? match.createdAt ?? ""),
          createdAt: match.createdAt ? String(match.createdAt) : undefined,
          notes: match.notes ? String(match.notes) : undefined,
          isSettled: Boolean(match.isSettled ?? match.settled),
        });
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load expense.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadFromGroup();
    return () => {
      cancelled = true;
    };
  }, [expense, groupId, expenseId]);

  const goBack = () => {
    if (groupId) {
      navigate(`/groups/${groupId}`);
    } else {
      navigate(-1);
    }
  };

  async function handleToggleSettled() {
    if (!expense || !groupId || actionBusy) return;
    setActionBusy(true);
    setError(null);
    const nextSettled = !expense.isSettled;
    try {
      const res = await fetch(
        `${API_BASE_URL}/api/v1/groups/${encodeURIComponent(groupId)}/expenses/${encodeURIComponent(expense.id)}`,
        {
          method: "PATCH",
          headers: getAuthHeaders(),
          body: JSON.stringify({
            isSettled: nextSettled,
            settledAt: nextSettled ? Date.now() : null,
          }),
        },
      );
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.message || "Failed to update expense status.");
      setExpense((prev) => (prev ? { ...prev, isSettled: nextSettled } : prev));
      window.dispatchEvent(new Event("splitmate:notifications-refresh"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update expense.");
    } finally {
      setActionBusy(false);
    }
  }

  async function handleDelete() {
    if (!expense || !groupId || actionBusy) return;
    setActionBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `${API_BASE_URL}/api/v1/groups/${encodeURIComponent(groupId)}/expenses/${encodeURIComponent(expense.id)}`,
        {
          method: "DELETE",
          headers: getAuthHeaders(),
        },
      );
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.message || "Failed to delete expense.");
      window.dispatchEvent(new Event("splitmate:notifications-refresh"));
      goBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete expense.");
      setActionBusy(false);
    }
  }

  const CategoryIcon = CATEGORY_ICONS[expense?.category || "Other"] || Receipt;
  const amountPaidByMe = expense
    ? expense.payers.find((p) => p.memberId === currentUserMemberId)?.amount ??
      (expense.paidById === currentUserMemberId ? expense.totalAmount : 0)
    : 0;
  const netDiff = expense ? amountPaidByMe - expense.yourShare : 0;
  const activeSplits = expense ? expense.splits.filter((s) => Number(s.amount) > 0.001) : [];

  return (
    <AppLayout
      title="Expense Details"
      headerActions={
        <button
          type="button"
          onClick={goBack}
          className="inline-flex h-8.5 items-center gap-1.5 rounded-full bg-white/15 px-3 text-xs font-bold text-white transition hover:bg-white/25 lg:bg-slate-100 lg:text-slate-700 lg:hover:bg-slate-200 dark:lg:bg-zinc-800 dark:lg:text-zinc-200 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back</span>
        </button>
      }
    >
      <div className="mx-auto max-w-2xl space-y-4 pb-20 sm:pb-8">
        {error && (
          <div className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-20 text-sm text-slate-500">
            <Loader2 className="mr-2 h-5 w-5 animate-spin text-purple-700" />
            Loading expense details...
          </div>
        ) : !expense ? (
          <div className="rounded-2xl border border-dashed border-slate-200 p-10 text-center dark:border-zinc-800">
            <Receipt className="mx-auto h-10 w-10 text-slate-400" />
            <p className="mt-3 text-base font-bold text-slate-900 dark:text-white">
              Expense not found
            </p>
            <button
              type="button"
              onClick={goBack}
              className="mt-4 rounded-full bg-purple-700 px-5 py-2 text-xs font-bold text-white cursor-pointer"
            >
              Go Back
            </button>
          </div>
        ) : (
          <>
            {/* HERO EXPENSE SUMMARY CARD */}
            <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300">
                    <CategoryIcon className="h-6 w-6" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="font-display text-xl font-extrabold text-slate-900 dark:text-white">
                      {expense.title}
                    </h2>
                    <p className="mt-0.5 text-xs font-medium text-slate-500 dark:text-zinc-400">
                      {expense.category} · {expense.date || "Recent"}
                    </p>
                  </div>
                </div>

                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${
                    expense.isSettled
                      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                      : "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {expense.isSettled ? "Settled" : "Unsettled"}
                </span>
              </div>

              <div className="mt-5 rounded-2xl bg-gradient-to-br from-purple-50 via-purple-50/70 to-indigo-50/50 px-4 py-4 text-center dark:from-purple-950/30 dark:via-purple-950/20 dark:to-indigo-950/20">
                <p className="text-[11px] font-bold uppercase tracking-wider text-purple-700/80 dark:text-purple-300/80">
                  Total Amount
                </p>
                <p className="mt-1 font-display text-4xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                  {formatCurrency(expense.totalAmount, currencyCode)}
                </p>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 font-semibold text-slate-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300">
                  <Calendar className="h-3.5 w-3.5 text-purple-600 dark:text-purple-400" />
                  {expense.date || "N/A"}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 font-semibold text-slate-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300">
                  <CreditCard className="h-3.5 w-3.5 text-purple-600 dark:text-purple-400" />
                  {expense.paymentMethod}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 font-semibold text-slate-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300">
                  <Divide className="h-3.5 w-3.5 text-purple-600 dark:text-purple-400" />
                  Split: {expense.splitType}
                </span>
              </div>
            </div>

            {/* YOUR NET IMPACT */}
            {!expense.isSettled && Math.abs(netDiff) > 0.009 && (
              <div
                className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-sm font-bold ${
                  netDiff > 0
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300"
                    : "border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-900/50 dark:bg-orange-950/30 dark:text-orange-300"
                }`}
              >
                <span>{netDiff > 0 ? "You will receive" : "You need to give"}</span>
                <span className="tabular-nums">
                  {formatCurrency(Math.abs(netDiff), currencyCode)}
                </span>
              </div>
            )}

            {/* PAID BY CARD */}
            <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
              <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                <UserCheck className="h-4 w-4 text-purple-600 dark:text-purple-400" />
                Paid By
              </div>
              <div className="divide-y divide-slate-100 dark:divide-zinc-800">
                {(expense.payers.length > 0
                  ? expense.payers
                  : [
                      {
                        memberId: expense.paidById,
                        memberName: expense.paidByName,
                        amount: expense.totalAmount,
                      },
                    ]
                ).map((payer, idx) => {
                  const isMe = payer.memberId === currentUserMemberId;
                  return (
                    <div key={`${payer.memberId}-${idx}`} className="flex items-center justify-between py-2 text-sm">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-purple-100 text-xs font-extrabold text-purple-700 dark:bg-purple-950 dark:text-purple-300">
                          {payer.memberName.charAt(0).toUpperCase()}
                        </span>
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {isMe ? `${payer.memberName} (You)` : payer.memberName}
                        </span>
                      </div>
                      <span className="font-bold tabular-nums text-slate-900 dark:text-white">
                        {formatCurrency(payer.amount, currencyCode)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* SHARE BREAKDOWN CARD */}
            {activeSplits.length > 0 && (
              <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
                <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  <Users className="h-4 w-4 text-purple-600 dark:text-purple-400" />
                  Share Breakdown ({activeSplits.length})
                </div>
                <div className="divide-y divide-slate-100 dark:divide-zinc-800">
                  {activeSplits.map((split) => {
                    const isMe = split.memberId === currentUserMemberId;
                    return (
                      <div key={split.memberId} className="flex items-center justify-between py-2.5 text-sm">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-700 dark:bg-zinc-800 dark:text-zinc-200">
                            {split.memberName.charAt(0).toUpperCase()}
                          </span>
                          <span
                            className={
                              isMe
                                ? "font-bold text-purple-700 dark:text-purple-300"
                                : "font-semibold text-slate-800 dark:text-zinc-200"
                            }
                          >
                            {isMe ? `${split.memberName} (You)` : split.memberName}
                          </span>
                        </div>
                        <span className="font-bold tabular-nums text-slate-900 dark:text-white">
                          {formatCurrency(split.amount, currencyCode)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* NOTES CARD */}
            {expense.notes && (
              <div className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="mb-1 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  <FileText className="h-3.5 w-3.5" />
                  Notes
                </div>
                <p className="text-sm italic text-slate-700 dark:text-zinc-300">
                  &ldquo;{expense.notes}&rdquo;
                </p>
              </div>
            )}

            {/* ACTIONS */}
            {groupId && (
              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={handleDelete}
                  className="inline-flex h-10 items-center gap-1.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 text-xs font-bold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Delete</span>
                </button>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={handleToggleSettled}
                  className="inline-flex h-10 items-center gap-1.5 rounded-2xl bg-purple-700 px-5 text-xs font-bold text-white shadow-xs transition hover:bg-purple-800 disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{expense.isSettled ? "Reopen Expense" : "Mark Settled"}</span>
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </AppLayout>
  );
}
