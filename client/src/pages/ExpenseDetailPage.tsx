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
  MessageSquare,
  Receipt,
  Send,
  ShoppingBag,
  SquarePen,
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
  const [commentText, setCommentText] = useState("");
  const [comments, setComments] = useState<Array<{ id: string; author: string; text: string }>>([]);
  const [sendingComment, setSendingComment] = useState(false);

  const receiptPhoto = expense
    ? (() => {
        try {
          return localStorage.getItem(`splitmate_receipt_${expense.id}`);
        } catch {
          return null;
        }
      })()
    : null;

  async function handlePostComment(textToSend: string) {
    const clean = textToSend.trim();
    if (!clean || !expense || !groupId || sendingComment) return;
    setSendingComment(true);
    let author = "You";
    try {
      const u = JSON.parse(localStorage.getItem("splitmate_user") || "{}");
      if (u.name || u.fullName) author = String(u.name || u.fullName);
    } catch {
      // ignore
    }
    setError(null);
    try {
      const res = await fetch(
        `${API_BASE_URL}/api/v1/groups/${encodeURIComponent(groupId)}/expenses/${encodeURIComponent(expense.id)}/comments`,
        {
          method: "POST",
          headers: getAuthHeaders(),
          body: JSON.stringify({ expenseId: expense.id, author, text: clean }),
        },
      );
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload.message || "Failed to post comment.");
      }
      const created = payload.data as { id?: string; author?: string; text?: string } | undefined;
      setComments((prev) => [
        ...prev,
        {
          id: String(created?.id ?? `c_${Date.now()}`),
          author: String(created?.author ?? author),
          text: String(created?.text ?? clean),
        },
      ]);
      setCommentText("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to post comment.");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setSendingComment(false);
    }
  }

  useEffect(() => {
    if (!groupId || !expenseId) return;

    let cancelled = false;
    async function loadFromGroup() {
      if (!expense) setLoading(true);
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
        const commentsRaw = Array.isArray(match.comments) ? match.comments : [];

        setComments(
          commentsRaw.map((c: Record<string, unknown>, idx: number) => ({
            id: String(c.id ?? `c_${idx}`),
            author: String(c.author ?? "Member"),
            text: String(c.text ?? ""),
          })),
        );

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
      navigate(`/groups/${groupId}`, { replace: true });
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
      try {
        localStorage.removeItem(`splitmate_group_state_${groupId}`);
        localStorage.removeItem("splitmate_groups_cache_v1");
        localStorage.removeItem("splitmate_friends_cache_v1");
      } catch {
        // ignore storage errors
      }
      window.dispatchEvent(new Event("splitmate:expenses-updated"));
      window.dispatchEvent(new Event("splitmate:notifications-refresh"));
      goBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete expense.");
      setActionBusy(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  const CategoryIcon = CATEGORY_ICONS[expense?.category || "Other"] || Receipt;
  const amountPaidByMe = expense
    ? expense.payers.find((p) => p.memberId === currentUserMemberId)?.amount ??
      (expense.paidById === currentUserMemberId ? expense.totalAmount : 0)
    : 0;
  const netDiff = expense ? amountPaidByMe - expense.yourShare : 0;
  const activeSplits = expense ? expense.splits.filter((s) => Number(s.amount) > 0.001) : [];
  const payersList = expense
    ? expense.payers.length > 0
      ? expense.payers
      : [{ memberId: expense.paidById, memberName: expense.paidByName, amount: expense.totalAmount }]
    : [];

  return (
    <AppLayout
      title="Receipt"
      headerActions={
        <button
          type="button"
          onClick={goBack}
          className="inline-flex h-8.5 items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-3 text-xs font-bold text-[#0f2924] shadow-2xs transition hover:bg-slate-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 cursor-pointer"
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
            <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#0f2924] dark:text-emerald-400" />
            Loading receipt...
          </div>
        ) : !expense ? (
          <div className="rounded-3xl border border-dashed border-slate-200 bg-white p-10 text-center dark:border-zinc-800 dark:bg-zinc-900">
            <Receipt className="mx-auto h-10 w-10 text-slate-400" />
            <p className="mt-3 text-base font-bold text-[#0f2924] dark:text-white">
              Receipt not found
            </p>
            <button
              type="button"
              onClick={goBack}
              className="mt-4 rounded-full bg-[#0f2924] px-5 py-2 text-xs font-bold text-white dark:bg-emerald-500 dark:text-zinc-950 cursor-pointer"
            >
              Go Back
            </button>
          </div>
        ) : (
          <div className="animate-receipt-drop space-y-2.5">
            {/* TOP DARK FOREST RECEIPT HALF WITH DEEP ZIG-ZAG BOTTOM */}
            <div className="overflow-hidden rounded-t-3xl drop-shadow-sm">
              <div className="bg-[#1c3238] px-5 pt-5 pb-4 text-white sm:px-6">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-200/90">
                    <Receipt className="h-4 w-4 text-emerald-300" />
                    SplitMate Receipt
                  </span>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${
                      expense.isSettled
                        ? "bg-emerald-400/20 text-emerald-200"
                        : "bg-amber-400/20 text-amber-200"
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {expense.isSettled ? "Settled" : "Unsettled"}
                  </span>
                </div>

                <div className="mt-4 flex items-center gap-3.5">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-emerald-300">
                    <CategoryIcon className="h-6 w-6" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate font-display text-xl font-extrabold text-white sm:text-2xl">
                      {expense.title}
                    </h2>
                    <p className="mt-0.5 text-xs font-medium text-emerald-100/80 sm:text-sm">
                      {expense.category} · {expense.date || "Recent"}
                    </p>
                  </div>
                </div>

                <div className="mt-4 border-t border-dashed border-white/15 pt-3.5 text-center">
                  <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-200/80">
                    Total Bill
                  </p>
                  <p className="mt-0.5 font-display text-3xl font-extrabold tabular-nums text-white sm:text-4xl">
                    {formatCurrency(expense.totalAmount, currencyCode)}
                  </p>
                </div>
              </div>
              <svg
                viewBox="0 0 240 16"
                preserveAspectRatio="none"
                className="block h-4 w-full text-[#1c3238]"
                aria-hidden="true"
              >
                <polygon
                  fill="currentColor"
                  points="0,0 240,0 240,2 225,16 210,2 195,16 180,2 165,16 150,2 135,16 120,2 105,16 90,2 75,16 60,2 45,16 30,2 15,16 0,2"
                />
              </svg>
            </div>

            {/* BOTTOM WHITE RECEIPT WIDGET WITH MATCHING DEEP ZIG-ZAG TOP */}
            <div className="overflow-hidden rounded-b-3xl drop-shadow-sm">
              <svg
                viewBox="0 0 240 16"
                preserveAspectRatio="none"
                className="block h-4 w-full text-[#fffdf9] dark:text-zinc-900"
                aria-hidden="true"
              >
                <polygon
                  fill="currentColor"
                  points="0,16 240,16 240,14 225,0 210,14 195,0 180,14 165,0 150,14 135,0 120,14 105,0 90,14 75,0 60,14 45,0 30,14 15,0 0,14"
                />
              </svg>

              {/* UNIFIED RECEIPT BODY */}
              <div className="space-y-4 bg-[#fffdf9] px-5 pt-3 pb-6 sm:px-6 dark:bg-zinc-900">
              {/* NET IMPACT */}
              {!expense.isSettled && Math.abs(netDiff) > 0.009 && (
                <div
                  className={`flex items-center justify-between rounded-2xl px-3.5 py-2.5 text-xs font-extrabold sm:text-sm ${
                    netDiff > 0
                      ? "bg-[#e6f7f1] text-[#0f2924] dark:bg-emerald-950/40 dark:text-emerald-300"
                      : "bg-[#ffedd5] text-orange-900 dark:bg-orange-950/40 dark:text-orange-300"
                  }`}
                >
                  <span>{netDiff > 0 ? "You will receive" : "You need to give"}</span>
                  <span className="tabular-nums">
                    {formatCurrency(Math.abs(netDiff), currencyCode)}
                  </span>
                </div>
              )}

              {/* METADATA CHIPS */}
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="inline-flex items-center gap-1 rounded-full bg-[#f8f7f4] px-2.5 py-1 font-semibold text-[#0f2924] dark:bg-zinc-800 dark:text-zinc-200">
                  <Calendar className="h-3 w-3 text-emerald-700 dark:text-emerald-400" />
                  {expense.date || "N/A"}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#f8f7f4] px-2.5 py-1 font-semibold text-[#0f2924] dark:bg-zinc-800 dark:text-zinc-200">
                  <CreditCard className="h-3 w-3 text-emerald-700 dark:text-emerald-400" />
                  {expense.paymentMethod}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#f8f7f4] px-2.5 py-1 font-semibold text-[#0f2924] dark:bg-zinc-800 dark:text-zinc-200">
                  <Divide className="h-3 w-3 text-emerald-700 dark:text-emerald-400" />
                  {expense.splitType}
                </span>
              </div>

              {/* PAID BY */}
              <div className="border-t border-dashed border-slate-200 pt-3 dark:border-zinc-800">
                <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <UserCheck className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                  Paid By
                </p>
                <div className="divide-y divide-slate-100 dark:divide-zinc-800">
                  {payersList.map((payer, idx) => {
                    const isMe = payer.memberId === currentUserMemberId;
                    return (
                      <div key={`${payer.memberId}-${idx}`} className="flex items-center justify-between py-2 text-xs sm:text-sm">
                        <div className="flex items-center gap-2">
                          <span className="flex h-6.5 w-6.5 items-center justify-center rounded-full bg-[#e6f7f1] text-[11px] font-extrabold text-[#0f2924] dark:bg-emerald-950 dark:text-emerald-300">
                            {payer.memberName.charAt(0).toUpperCase()}
                          </span>
                          <span className="font-semibold text-[#0f2924] dark:text-white">
                            {isMe ? `${payer.memberName} (You)` : payer.memberName}
                          </span>
                        </div>
                        <span className="font-bold tabular-nums text-[#0f2924] dark:text-white">
                          {formatCurrency(payer.amount, currencyCode)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* SHARE BREAKDOWN */}
              {activeSplits.length > 0 && (
                <div className="border-t border-dashed border-slate-200 pt-3 dark:border-zinc-800">
                  <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <Users className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                    Split Breakdown ({activeSplits.length})
                  </p>
                  <div className="divide-y divide-slate-100 dark:divide-zinc-800">
                    {activeSplits.map((split) => {
                      const isMe = split.memberId === currentUserMemberId;
                      return (
                        <div key={split.memberId} className="flex items-center justify-between py-2 text-xs sm:text-sm">
                          <div className="flex items-center gap-2">
                            <span className="flex h-6.5 w-6.5 items-center justify-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-700 dark:bg-zinc-800 dark:text-zinc-200">
                              {split.memberName.charAt(0).toUpperCase()}
                            </span>
                            <span
                              className={
                                isMe
                                  ? "font-bold text-emerald-700 dark:text-emerald-300"
                                  : "font-medium text-slate-700 dark:text-zinc-200"
                              }
                            >
                              {isMe ? `${split.memberName} (You)` : split.memberName}
                            </span>
                          </div>
                          <span className="font-bold tabular-nums text-[#0f2924] dark:text-white">
                            {formatCurrency(split.amount, currencyCode)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* NOTES & BILL PHOTO */}
              {(expense.notes || receiptPhoto) && (
                <div className="space-y-2.5 border-t border-dashed border-slate-200 pt-3 dark:border-zinc-800">
                  {expense.notes && (
                    <div>
                      <p className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        <FileText className="h-3 w-3" />
                        Notes
                      </p>
                      <p className="text-xs italic text-slate-600 dark:text-zinc-300">
                        &ldquo;{expense.notes}&rdquo;
                      </p>
                    </div>
                  )}
                  {receiptPhoto && (
                    <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-zinc-800">
                      <img src={receiptPhoto} alt="Attached bill" className="max-h-56 w-full object-cover" />
                    </div>
                  )}
                </div>
              )}

              {/* COMMENTS & QUICK REACTIONS */}
              {groupId && (
                <div className="space-y-2.5 border-t border-dashed border-slate-200 pt-3 dark:border-zinc-800">
                  <div className="flex items-center justify-between">
                    <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      <MessageSquare className="h-3 w-3 text-emerald-700 dark:text-emerald-400" />
                      Comments &amp; Reactions
                    </p>
                    <div className="flex items-center gap-1">
                      {["👍", "❤️", "🙏", "🎉"].map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => void handlePostComment(emoji)}
                          className="flex h-7 w-7 items-center justify-center rounded-full bg-[#f8f7f4] text-xs transition hover:scale-110 hover:bg-[#e6f7f1] dark:bg-zinc-800 cursor-pointer"
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  </div>

                  {comments.length > 0 && (
                    <div className="space-y-1.5">
                      {comments.map((c) => (
                        <div
                          key={c.id}
                          className="rounded-xl bg-[#f8f7f4] px-3 py-2 text-xs dark:bg-zinc-800/70"
                        >
                          <span className="font-bold text-[#0f2924] dark:text-emerald-300">{c.author}: </span>
                          <span className="text-slate-700 dark:text-zinc-200">{c.text}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="Add a comment..."
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handlePostComment(commentText);
                        }
                      }}
                      className="h-9 flex-1 rounded-full border border-slate-200 bg-white px-3.5 text-xs outline-none focus:border-[#0f2924] dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                    />
                    <button
                      type="button"
                      disabled={!commentText.trim() || sendingComment}
                      onClick={() => void handlePostComment(commentText)}
                      aria-label="Send comment"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0f2924] text-white transition hover:brightness-110 disabled:opacity-40 dark:bg-emerald-500 dark:text-zinc-950 cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* RECEIPT FOOTER ACTIONS */}
              {groupId && (
                <div className="flex items-center justify-between gap-2 border-t border-dashed border-slate-200 pt-4 dark:border-zinc-800">
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={handleDelete}
                    className="inline-flex h-10 items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3.5 text-xs font-bold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete</span>
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() =>
                      navigate(
                        `/expenses?groupId=${encodeURIComponent(groupId)}&editExpenseId=${encodeURIComponent(expense.id)}`,
                        { state: { editExpense: expense } },
                      )
                    }
                    className="inline-flex h-10 items-center gap-1.5 rounded-full border border-emerald-200 bg-[#e6f7f1] px-4 text-xs font-bold text-[#0f2924] transition hover:brightness-95 disabled:opacity-50 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 cursor-pointer"
                  >
                    <SquarePen className="h-3.5 w-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={handleToggleSettled}
                    className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-[#0f2924] px-4 text-xs font-bold text-white shadow-sm transition hover:brightness-110 disabled:opacity-50 dark:bg-emerald-500 dark:text-zinc-950 cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>{expense.isSettled ? "Reopen" : "Mark Settled"}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
        )}
      </div>
    </AppLayout>
  );
}
