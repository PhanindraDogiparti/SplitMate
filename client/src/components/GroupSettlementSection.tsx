import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BellRing,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Handshake,
  Info,
  Pencil,
  Sparkles,
  X,
} from "lucide-react";

export interface SettlementMember {
  id: string;
  name: string;
  upiId?: string;
  netBalance: number;
}

export interface PendingTransferItem {
  id: string;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  toUpi?: string;
  amount: number;
}

export interface CompletedSettlementItem {
  id: string;
  fromId?: string;
  from: string;
  toId?: string;
  to: string;
  amount: number;
  remainingAfter?: number;
  method: string;
  referenceId?: string;
  completedAt: string;
}

interface GroupSettlementSectionProps {
  mobileTab: "SETTLE" | "EXPENSES" | "MEMBERS";
  currencyCode: string;
  currentUserMemberId?: string;
  membersList: SettlementMember[];
  pendingTransfers: PendingTransferItem[];
  formatINR: (value: number, currency?: string) => string;
  errorText?: string | null;
  onCloseMobile?: () => void;
  onError: (message: string) => void;
  onApplySettlement: (params: {
    fromId: string;
    fromName: string;
    toId: string;
    toName: string;
    amount: number;
    method?: string;
    referenceId?: string;
  }) => Promise<boolean>;
}

export default function GroupSettlementSection({
  mobileTab,
  currencyCode,
  currentUserMemberId,
  membersList,
  pendingTransfers,
  formatINR,
  errorText,
  onCloseMobile,
  onError,
  onApplySettlement,
}: GroupSettlementSectionProps) {
  const [copiedUpi, setCopiedUpi] = useState<string | null>(null);
  const [remindedId, setRemindedId] = useState<string | null>(null);
  const [selectedTransferId, setSelectedTransferId] = useState<string>("");
  const [customPayTransferId, setCustomPayTransferId] = useState<string | null>(null);
  const [customPayAmount, setCustomPayAmount] = useState<string>("");
  const [customPayMethod, setCustomPayMethod] = useState<string>("UPI");
  const [paymentSuccess, setPaymentSuccess] = useState<{
    fromName: string;
    toName: string;
    amount: number;
  } | null>(null);

  useEffect(() => {
    if (mobileTab === "SETTLE") {
      window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
      setSelectedTransferId("");
      setCustomPayTransferId(null);
    }
  }, [mobileTab]);

  const [showCustomSettleForm, setShowCustomSettleForm] = useState(false);
  const [manualFromId, setManualFromId] = useState("");
  const [manualToId, setManualToId] = useState("");
  const [manualAmount, setManualAmount] = useState("");
  const [manualMethod, setManualMethod] = useState("UPI");
  const [manualRefId, setManualRefId] = useState("");

  const currentMember = membersList.find((m) => m.id === currentUserMemberId);
  const payableTransfers = currentUserMemberId
    ? pendingTransfers.filter(
        (tr) => tr.fromId === currentUserMemberId || tr.toId === currentUserMemberId,
      )
    : pendingTransfers;
  const selectedTransfer =
    payableTransfers.length === 1
      ? payableTransfers[0]
      : payableTransfers.find((item) => item.id === selectedTransferId) || null;
  const canUseCustomSettle =
    !currentUserMemberId || Math.abs(currentMember?.netBalance ?? 0) > 0.009;
  const customFromOptions =
    currentMember && currentMember.netBalance < -0.009
      ? [currentMember]
      : membersList.filter((m) => m.netBalance < -0.009);
  const customToOptions =
    currentMember && currentMember.netBalance > 0.009
      ? [currentMember]
      : membersList.filter((m) => m.netBalance > 0.009);

  function triggerPaymentAchievement(fromName: string, toName: string, amount: number) {
    setPaymentSuccess({ fromName, toName, amount });
    window.setTimeout(() => {
      setPaymentSuccess(null);
      window.scrollTo({ top: 0, behavior: "smooth" });
      onCloseMobile?.();
    }, 500);
  }

  async function handleConfirmCustomTransfer(tr: PendingTransferItem) {
    const entered = parseFloat(customPayAmount);
    if (!Number.isFinite(entered) || entered <= 0) {
      onError("Enter a valid amount to settle.");
      return;
    }
    if (Math.round(entered * 100) > Math.round(tr.amount * 100)) {
      onError(`Amount cannot exceed ${formatINR(tr.amount, currencyCode)}.`);
      return;
    }

    const ok = await onApplySettlement({
      fromId: tr.fromId,
      fromName: tr.fromName,
      toId: tr.toId,
      toName: tr.toName,
      amount: entered,
      method: customPayMethod,
    });

    if (ok) {
      setCustomPayTransferId(null);
      setCustomPayAmount("");
      triggerPaymentAchievement(
        tr.fromId === currentUserMemberId ? "You" : tr.fromName,
        tr.toId === currentUserMemberId ? "You" : tr.toName,
        entered,
      );
    }
  }

  async function handleManualSettlementSubmit(e: React.FormEvent) {
    e.preventDefault();
    const numeric = parseFloat(manualAmount);
    const receiverId =
      manualToId || membersList.find((m) => m.netBalance > 0.009)?.id || "";
    if (!manualFromId || !receiverId || manualFromId === receiverId) {
      onError("Select two different members.");
      return;
    }
    if (!Number.isFinite(numeric) || numeric <= 0) {
      onError("Enter a valid positive settlement amount.");
      return;
    }

    const fromMember = membersList.find((m) => m.id === manualFromId);
    const toMember = membersList.find((m) => m.id === receiverId);
    if (!fromMember || !toMember) return;
    if (fromMember.netBalance >= 0 || toMember.netBalance <= 0) {
      onError("Choose a member who owes and a member who is owed.");
      return;
    }
    const maxSettlement = Math.min(-fromMember.netBalance, toMember.netBalance);
    if (Math.round(numeric * 100) > Math.round(maxSettlement * 100)) {
      onError(`Amount cannot exceed ${formatINR(maxSettlement, currencyCode)}.`);
      return;
    }

    const succeeded = await onApplySettlement({
      fromId: fromMember.id,
      fromName: fromMember.name,
      toId: toMember.id,
      toName: toMember.name,
      amount: numeric,
      method: manualMethod,
      referenceId: manualRefId.trim() || undefined,
    });

    if (succeeded) {
      setManualAmount("");
      setManualRefId("");
      setShowCustomSettleForm(false);
      triggerPaymentAchievement(
        fromMember.id === currentUserMemberId ? "You" : fromMember.name,
        toMember.id === currentUserMemberId ? "You" : toMember.name,
        numeric,
      );
    }
  }

  if (paymentSuccess) {
    const celebrationNode = (
      <div className="animate-page-enter fixed inset-0 z-[100] flex h-dvh w-full flex-col items-center justify-center bg-[#e6f7f1] px-6 text-center dark:bg-zinc-950">
        <div className="relative flex h-24 w-24 items-center justify-center">
          <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400/30" />
          <div className="animate-receipt-drop relative flex h-20 w-20 items-center justify-center rounded-full bg-emerald-600 text-white shadow-xl shadow-emerald-600/30">
            <CheckCircle2 className="h-10 w-10" />
          </div>
          <Sparkles className="absolute -top-1 -right-1 h-6 w-6 animate-bounce text-amber-500" />
        </div>
        <h2 className="mt-6 font-display text-2xl font-extrabold text-[#0f2924] dark:text-white">
          Payment Recorded!
        </h2>
        <p className="mt-2 text-sm font-semibold text-emerald-800 dark:text-emerald-300">
          {paymentSuccess.fromName} paid {paymentSuccess.toName}
        </p>
        <p className="mt-1 font-display text-3xl font-extrabold tabular-nums text-[#0f2924] dark:text-white">
          {formatINR(paymentSuccess.amount, currencyCode)}
        </p>
        <p className="mt-6 text-xs font-medium text-slate-500 dark:text-zinc-400">
          Returning to group...
        </p>
      </div>
    );
    return typeof document !== "undefined" ? createPortal(celebrationNode, document.body) : celebrationNode;
  }

  const settleContent = (
    <div
      className={`${
        mobileTab === "SETTLE"
          ? "fixed inset-0 z-[90] flex h-dvh w-full flex-col overflow-hidden bg-[#e6f7f1] p-4 dark:bg-zinc-950 lg:static lg:z-auto lg:block lg:h-auto lg:rounded-3xl lg:border lg:border-slate-200/80 lg:bg-white lg:p-5 lg:shadow-2xs lg:dark:border-zinc-800 lg:dark:bg-zinc-900"
          : "hidden lg:block lg:rounded-3xl lg:border lg:border-slate-200/80 lg:bg-white lg:p-5 lg:shadow-2xs lg:dark:border-zinc-800 lg:dark:bg-zinc-900"
      }`}
    >
      {/* DECORATIVE SOFT BACKGROUND BLOBS (MOBILE) */}
      {mobileTab === "SETTLE" && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden lg:hidden" aria-hidden="true">
          <div className="absolute -top-16 -right-16 h-56 w-56 rounded-full bg-emerald-200/40 blur-3xl dark:bg-emerald-900/20" />
          <div className="absolute -bottom-20 -left-16 h-64 w-64 rounded-full bg-teal-200/35 blur-3xl dark:bg-teal-900/15" />
        </div>
      )}
      <div className="flex shrink-0 items-center justify-between gap-2 pb-3 lg:pb-0">
        <div className="flex items-center gap-2.5">
          {onCloseMobile && (
            <button
              type="button"
              onClick={() => {
                if (payableTransfers.length > 1 && selectedTransfer) {
                  setSelectedTransferId("");
                  setCustomPayTransferId(null);
                } else {
                  onCloseMobile();
                }
              }}
              aria-label={payableTransfers.length > 1 && selectedTransfer ? "Back to settle list" : "Back to group"}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200/80 bg-white text-[#0f2924] shadow-2xs transition hover:bg-slate-100 lg:hidden dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <span className="hidden h-8 w-8 items-center justify-center rounded-xl bg-[#e6f7f1] text-[#0f2924] lg:flex dark:bg-emerald-950/60 dark:text-emerald-300">
            <Handshake className="h-4 w-4" />
          </span>
          <h2 className="font-display text-lg font-extrabold text-[#0f2924] lg:text-base lg:font-bold dark:text-white">
            {payableTransfers.length > 1 && !selectedTransfer ? "Settle up" : "Record a payment"}
          </h2>
        </div>

        {canUseCustomSettle && (
          <button
            type="button"
            onClick={() => {
              if (showCustomSettleForm) {
                setShowCustomSettleForm(false);
                return;
              }
              const fromId = customFromOptions[0]?.id ?? "";
              const toId =
                customToOptions.find((m) => m.id !== fromId)?.id ??
                customToOptions[0]?.id ??
                "";
              setManualFromId(fromId);
              setManualToId(toId);
              setShowCustomSettleForm(true);
            }}
            className="rounded-full bg-[#e6f7f1] px-3.5 py-1.5 text-xs font-bold text-[#0f2924] hover:bg-emerald-100 dark:bg-emerald-950 dark:text-emerald-300 dark:hover:bg-emerald-900 cursor-pointer"
          >
            {showCustomSettleForm ? "Close" : "+ Custom"}
          </button>
        )}
      </div>

      <div className="flex flex-1 flex-col justify-center overflow-hidden lg:block lg:overflow-visible">
      {errorText && (
        <div
          role="alert"
          className="mb-3 flex items-center justify-between gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/50 dark:text-rose-300"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorText}</span>
          </div>
          <button
            type="button"
            onClick={() => onError("")}
            aria-label="Dismiss error"
            className="rounded-lg p-0.5 text-rose-500 hover:bg-rose-100 dark:hover:bg-rose-900/40 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {showCustomSettleForm && canUseCustomSettle && (
        <form
          onSubmit={handleManualSettlementSubmit}
          className="animate-page-enter fixed inset-0 z-50 flex h-dvh w-full flex-col justify-between overflow-hidden bg-[#f8f7f4] sm:static sm:mt-3 sm:h-auto sm:space-y-3 sm:rounded-2xl sm:border sm:border-emerald-200 sm:bg-[#e6f7f1]/40 sm:p-3.5 dark:bg-zinc-950 sm:dark:border-emerald-800/70 sm:dark:bg-emerald-950/20"
        >
          <div>
            {/* MOBILE FULL-PAGE HEADER */}
            <div className="flex items-center justify-between bg-[#e6f7f1] px-4 py-3.5 sm:bg-transparent sm:p-0 dark:bg-zinc-900 sm:dark:bg-transparent">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0f2924] text-white sm:hidden dark:bg-emerald-500 dark:text-zinc-950">
                  <Handshake className="h-4 w-4" />
                </span>
                <div>
                  <p className="font-display text-base font-extrabold text-[#0f2924] sm:text-xs sm:font-bold dark:text-white">
                    Record Settlement
                  </p>
                  <p className="text-[11px] text-slate-600 sm:hidden dark:text-zinc-400">
                    Custom or partial payment
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCustomSettleForm(false)}
                aria-label="Close settle form"
                className="flex h-8.5 w-8.5 items-center justify-center rounded-full bg-white text-[#0f2924] shadow-2xs sm:hidden dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3.5 p-4 sm:mt-3 sm:p-0">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-[#0f2924] dark:text-zinc-200">
                    From
                  </label>
                  <div className="relative mt-1">
                    <select
                      value={manualFromId}
                      onChange={(e) => {
                        const nextFromId = e.target.value;
                        setManualFromId(nextFromId);
                        if (nextFromId === manualToId) {
                          setManualToId(
                            customToOptions.find((m) => m.id !== nextFromId)?.id ?? "",
                          );
                        }
                      }}
                      className="h-11 w-full appearance-none rounded-2xl border border-slate-200 bg-white pr-7 pl-3 text-xs font-bold text-[#0f2924] sm:h-10 sm:rounded-xl dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
                    >
                      {customFromOptions.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.id === currentUserMemberId ? "You" : m.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500 dark:text-zinc-400" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0f2924] dark:text-zinc-200">
                    To
                  </label>
                  <div className="relative mt-1">
                    <select
                      value={manualToId}
                      onChange={(e) => setManualToId(e.target.value)}
                      className="h-11 w-full appearance-none rounded-2xl border border-slate-200 bg-white pr-7 pl-3 text-xs font-bold text-[#0f2924] sm:h-10 sm:rounded-xl dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
                    >
                      {customToOptions.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.id === currentUserMemberId ? "You" : m.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500 dark:text-zinc-400" />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-[#0f2924] dark:text-zinc-200">
                    Amount ({currencyCode})
                  </label>
                  <input
                    required
                    type="number"
                    step="0.01"
                    min="0.01"
                    placeholder="500.00"
                    value={manualAmount}
                    onChange={(e) => setManualAmount(e.target.value)}
                    className="mt-1 h-11 w-full rounded-2xl border border-slate-200 bg-white px-3 text-sm font-bold text-[#0f2924] tabular-nums outline-none focus:border-[#0f2924] sm:h-10 sm:rounded-xl sm:text-xs dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0f2924] dark:text-zinc-200">
                    Method
                  </label>
                  <div className="relative mt-1">
                    <select
                      value={manualMethod}
                      onChange={(e) => setManualMethod(e.target.value)}
                      className="h-11 w-full appearance-none rounded-2xl border border-slate-200 bg-white pr-7 pl-3 text-xs font-bold text-[#0f2924] sm:h-10 sm:rounded-xl dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
                    >
                      <option value="UPI">UPI</option>
                      <option value="Cash">Cash</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                    </select>
                    <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500 dark:text-zinc-400" />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0f2924] sm:hidden dark:text-zinc-200">
                  Reference ID (Optional)
                </label>
                <input
                  placeholder="Optional UPI / Transaction Ref ID"
                  value={manualRefId}
                  onChange={(e) => setManualRefId(e.target.value)}
                  className="mt-1 h-11 w-full rounded-2xl border border-slate-200 bg-white px-3 text-xs font-medium text-[#0f2924] placeholder:text-slate-400 outline-none focus:border-[#0f2924] sm:mt-0 sm:h-10 sm:rounded-xl dark:border-zinc-700 dark:bg-zinc-900 dark:text-white dark:placeholder:text-zinc-500"
                />
              </div>
            </div>
          </div>

          <div className="border-t border-slate-200/80 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:border-0 sm:bg-transparent sm:p-0 dark:border-zinc-800 dark:bg-zinc-900 sm:dark:bg-transparent">
            <button
              type="submit"
              className="flex h-11 w-full items-center justify-center gap-1.5 rounded-full bg-[#0f2924] text-xs font-bold text-white shadow-sm transition hover:brightness-110 sm:h-10 sm:rounded-xl dark:bg-emerald-500 dark:text-zinc-950 cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4" />
              Record Payment
            </button>
          </div>
        </form>
      )}

      {payableTransfers.length === 0 ? (
        <div className="mt-3 rounded-2xl border border-emerald-200/80 bg-[#e6f7f1] p-5 text-center dark:border-emerald-800/60 dark:bg-emerald-950/35">
          <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-600 dark:text-emerald-400" />
          <p className="mt-2 text-sm font-bold text-[#0f2924] dark:text-emerald-200">
            All settled up!
          </p>
          <p className="mt-0.5 text-xs text-emerald-800 dark:text-emerald-300">
            No pending payments to pay or receive.
          </p>
        </div>
      ) : !selectedTransfer ? (
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-start space-y-2.5 overflow-y-auto py-2 lg:mt-3 lg:py-0">
          <p className="px-1 text-xs font-bold uppercase tracking-wider text-[#0f2924]/70 dark:text-emerald-300/80">
            Choose a balance to settle ({payableTransfers.length})
          </p>
          <div className="divide-y divide-slate-100 rounded-3xl border border-slate-200/80 bg-white shadow-2xs dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
            {payableTransfers.map((item) => {
              const isReceivingItem = item.toId === currentUserMemberId;
              const otherName = isReceivingItem ? item.fromName : item.toName;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelectedTransferId(item.id);
                    setCustomPayTransferId(null);
                  }}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-[#e6f7f1]/50 dark:hover:bg-zinc-800/60 cursor-pointer"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-display text-sm font-extrabold text-white ${
                        isReceivingItem
                          ? "bg-gradient-to-br from-emerald-600 to-teal-700"
                          : "bg-gradient-to-br from-orange-500 to-rose-600"
                      }`}
                    >
                      {otherName.charAt(0).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[#0f2924] dark:text-white">
                        {otherName}
                      </p>
                      <p
                        className={`text-xs font-semibold ${
                          isReceivingItem
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-orange-600 dark:text-orange-400"
                        }`}
                      >
                        {isReceivingItem ? "You will receive" : "You need to give"}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={`font-display text-sm font-extrabold tabular-nums ${
                        isReceivingItem
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-orange-600 dark:text-orange-400"
                      }`}
                    >
                      {formatINR(item.amount, currencyCode)}
                    </span>
                    <ArrowRight className="h-4 w-4 text-slate-400" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : (() => {
        const tr = selectedTransfer;
        const isCustomOpen = customPayTransferId === tr.id;
        const isReceiving = tr.toId === currentUserMemberId;
        return (
          <div className="flex flex-1 flex-col justify-between py-2 lg:mt-3 lg:block lg:space-y-3 lg:py-0">
            <div
              key={tr.id}
              className="animate-receipt-drop relative flex flex-1 flex-col items-center justify-between py-2 text-center lg:block lg:rounded-3xl lg:border lg:border-slate-200/80 lg:bg-white lg:px-5 lg:py-6 dark:lg:border-zinc-800 dark:lg:bg-zinc-900"
            >
                <div className="flex w-full flex-1 flex-col items-center justify-center space-y-5">
                <span
                  className={`inline-flex items-center rounded-full px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider ${
                    isReceiving
                      ? "bg-[#e6f7f1] text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                      : "bg-orange-50 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300"
                  }`}
                >
                  {isReceiving ? "You will receive" : "You need to pay"}
                </span>
                {/* WHOM TO WHOM TWO-ICON ROW WITH NAMES BELOW */}
                <div className="flex items-start justify-center gap-6">
                  <div className="flex flex-col items-center gap-1.5">
                    <span className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-rose-600 via-pink-700 to-amber-600 font-display text-lg font-extrabold text-white shadow-sm">
                      {(tr.fromId === currentUserMemberId ? "You" : tr.fromName).charAt(0).toUpperCase()}
                    </span>
                    <span className="max-w-[90px] truncate text-xs font-bold text-[#0f2924] dark:text-zinc-200">
                      {tr.fromId === currentUserMemberId ? "You" : tr.fromName}
                    </span>
                  </div>

                  <ArrowRight className="mt-4 h-6 w-6 text-slate-600 animate-pulse dark:text-zinc-300" />

                  <div className="flex flex-col items-center gap-1.5">
                    <span className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-emerald-600 via-teal-600 to-emerald-800 font-display text-lg font-extrabold text-white shadow-sm">
                      {(tr.toId === currentUserMemberId ? "You" : tr.toName).charAt(0).toUpperCase()}
                    </span>
                    <span className="max-w-[90px] truncate text-xs font-bold text-[#0f2924] dark:text-zinc-200">
                      {tr.toId === currentUserMemberId ? "You" : tr.toName}
                    </span>
                  </div>
                </div>

                {/* WHO PAID WHOM TEXT */}
                <p className="mt-4 text-sm font-semibold text-slate-800 dark:text-zinc-200">
                  {tr.fromId === currentUserMemberId ? "You" : tr.fromName} paid{" "}
                  {tr.toId === currentUserMemberId ? "You" : tr.toName}
                </p>
                {tr.toUpi && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(tr.toUpi!);
                      setCopiedUpi(tr.id);
                      setTimeout(() => setCopiedUpi(null), 2000);
                    }}
                    className="mt-0.5 inline-flex items-center gap-1 text-xs text-slate-500 hover:text-[#0f2924] dark:text-zinc-400 cursor-pointer"
                  >
                    <span>{tr.toUpi}</span>
                    <Copy className="h-3 w-3" />
                    {copiedUpi === tr.id && <span className="text-emerald-600 font-bold">Copied</span>}
                  </button>
                )}

                {/* HUGE AMOUNT + PEN EDIT BUTTON */}
                <div className="mt-5 flex items-center justify-center gap-2.5">
                  {!isCustomOpen ? (
                    <>
                      <span className="text-lg font-bold text-slate-500 dark:text-zinc-400">₹</span>
                      <span className="font-display text-4xl font-extrabold tracking-tight tabular-nums text-[#0f2924] sm:text-5xl dark:text-white">
                        {tr.amount.toFixed(2)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setCustomPayTransferId(tr.id);
                          setCustomPayAmount(String(tr.amount));
                        }}
                        aria-label="Edit settlement amount"
                        title="Edit amount"
                        className="flex h-9 w-9 items-center justify-center rounded-full text-slate-600 transition hover:bg-slate-100 hover:text-[#0f2924] dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
                      >
                        <Pencil className="h-4.5 w-4.5" />
                      </button>
                    </>
                  ) : (
                    <div className="flex items-center justify-center gap-2">
                      <span className="text-lg font-bold text-slate-500 dark:text-zinc-400">
                        ₹
                      </span>
                      <input
                        type="number"
                        autoFocus
                        step="0.01"
                        min="0.01"
                        max={tr.amount}
                        value={customPayAmount}
                        onChange={(e) => setCustomPayAmount(e.target.value)}
                        className="w-40 border-b-2 border-[#0f2924] bg-transparent pb-0.5 text-center font-display text-4xl font-extrabold tracking-tight text-[#0f2924] tabular-nums outline-none sm:text-5xl dark:border-emerald-400 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => setCustomPayTransferId(null)}
                        aria-label="Cancel edit"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-black/5 dark:text-zinc-300 cursor-pointer"
                      >
                        <X className="h-4.5 w-4.5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* INFO CALLOUT BOX */}
                <div className="mt-5 flex w-full max-w-sm items-start gap-2.5 rounded-2xl border border-slate-200/80 bg-[#f8f7f4] px-3.5 py-3 text-left text-xs text-slate-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    You are recording a payment that happened outside SplitMate. No money will be moved.
                  </span>
                </div>
                </div>

                {/* REMIND & RECORD A PAYMENT ACTIONS */}
                <div className="mt-5 w-full max-w-sm space-y-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      const amtText = formatINR(
                        isCustomOpen ? parseFloat(customPayAmount) || tr.amount : tr.amount,
                        currencyCode,
                      );
                      const msg = `Hey ${tr.fromId === currentUserMemberId ? tr.toName : tr.fromName}, friendly reminder for ${amtText} settlement on SplitMate${tr.toUpi ? ` (UPI: ${tr.toUpi})` : ""}.`;
                      if (navigator.share) {
                        void navigator.share({ title: "SplitMate Reminder", text: msg }).catch(() => {});
                      } else {
                        navigator.clipboard?.writeText(msg);
                      }
                      setRemindedId(tr.id);
                      setTimeout(() => setRemindedId(null), 2000);
                    }}
                    className="flex h-11 w-full items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 transition hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 cursor-pointer"
                  >
                    <BellRing className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                    <span>{remindedId === tr.id ? "Reminder Copied!" : "Send Reminder"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      if (isCustomOpen) {
                        await handleConfirmCustomTransfer(tr);
                      } else {
                        const ok = await onApplySettlement({
                          fromId: tr.fromId,
                          fromName: tr.fromName,
                          toId: tr.toId,
                          toName: tr.toName,
                          amount: tr.amount,
                          method: customPayMethod,
                        });
                        if (ok) {
                          triggerPaymentAchievement(
                            tr.fromId === currentUserMemberId ? "You" : tr.fromName,
                            tr.toId === currentUserMemberId ? "You" : tr.toName,
                            tr.amount,
                          );
                        }
                      }
                    }}
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-emerald-700 px-5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-800 active:scale-[0.98] dark:bg-emerald-500 dark:text-zinc-950 cursor-pointer"
                  >
                    <span>
                      {isCustomOpen
                        ? `Record ${formatINR(parseFloat(customPayAmount) || 0, currencyCode)}`
                        : "Record a payment"}
                    </span>
                  </button>
                </div>
              </div>
          </div>
        );
      })()}
      </div>
    </div>
  );

  if (mobileTab === "SETTLE" && typeof document !== "undefined" && window.innerWidth < 1024) {
    return createPortal(settleContent, document.body);
  }

  return settleContent;
}
