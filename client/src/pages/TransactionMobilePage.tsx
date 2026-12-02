import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  FolderKanban,
  Receipt,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Wallet,
} from "lucide-react";

export type TxFilterTab = "ALL" | "PAID_BY_YOU" | "INVOLVED" | "SETTLED_UP";

export interface LedgerEntry {
  id: string;
  kind: "EXPENSE" | "SETTLEMENT";
  title: string;
  groupName: string;
  category: string;
  paidBy: string;
  paidByYou: boolean;
  paidByYouAmount?: number;
  totalAmount: number;
  yourShare: number;
  netImpact: number;
  splitType?: string;
  paymentMethod: string;
  referenceId?: string;
  status: "ACTIVE" | "COMPLETED" | "PENDING";
  date: string;
  notes?: string;
}

interface TransactionSummary {
  allCount: number;
  paidByYouCount: number;
  involvedCount: number;
  settledCount: number;
  totalPaidByYou: number;
  totalInvolvedShare: number;
  totalSettledVolume: number;
}

interface TransactionMobilePageProps {
  summary: TransactionSummary;
  filteredTransactions: LedgerEntry[];
  activeFilterCount: number;
  activeTab: TxFilterTab;
  dateFilter: string;
  selectedGroup: string;
  kindFilter: string;
  statusFilter: string;
  sortBy: string;
  searchQuery: string;
  onTabChange: (tab: TxFilterTab) => void;
  onSearchChange: (value: string) => void;
  onResetFilters: () => void;
  onOpenFilters: () => void;
  onExportCsv: () => void;
  expandedId: string | null;
  onToggleExpanded: (id: string) => void;
}

function formatINR(value: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatMobileDate(raw: string): string {
  if (!raw) return "";
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default function TransactionMobilePage({
  summary,
  filteredTransactions,
  activeFilterCount,
  activeTab,
  dateFilter,
  selectedGroup,
  kindFilter,
  statusFilter,
  sortBy,
  searchQuery,
  onTabChange,
  onSearchChange,
  onResetFilters,
  onOpenFilters,
  onExportCsv,
  expandedId,
  onToggleExpanded,
}: TransactionMobilePageProps) {
  const activeFilters = [
    activeTab !== "ALL" && `View: ${activeTab.replace(/_/g, " ")}`,
    dateFilter !== "ALL" && `Date: ${dateFilter.replace(/_/g, " ")}`,
    selectedGroup !== "ALL" && `Group: ${selectedGroup}`,
    kindFilter !== "ALL" && `Type: ${kindFilter}`,
    statusFilter !== "ALL" && `Status: ${statusFilter}`,
    sortBy !== "RECENT" && "Sorted",
  ].filter((label): label is string => Boolean(label));

  const quickTabs: Array<{ id: TxFilterTab; label: string; count: number }> = [
    { id: "ALL", label: "All", count: summary.allCount },
    { id: "PAID_BY_YOU", label: "Paid by you", count: summary.paidByYouCount },
    { id: "INVOLVED", label: "Involved", count: summary.involvedCount },
    { id: "SETTLED_UP", label: "Settled", count: summary.settledCount },
  ];

  return (
    <div className="space-y-3 pb-20 sm:hidden">
      {/* 2-col + full-width summary strip so currency never wraps mid-number */}
      <section className="grid grid-cols-2 gap-2.5">
        <div className="min-w-0 rounded-2xl border border-indigo-200/80 bg-white p-3.5 shadow-2xs dark:border-indigo-900/60 dark:bg-zinc-900">
          <div className="flex items-center justify-between gap-1.5">
            <span className="truncate text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              Paid ({summary.paidByYouCount})
            </span>
            <Wallet className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
          </div>
          <p className="mt-1.5 truncate font-display text-base font-extrabold tabular-nums text-slate-900 dark:text-white">
            {formatINR(summary.totalPaidByYou)}
          </p>
        </div>

        <div className="min-w-0 rounded-2xl border border-rose-200/80 bg-white p-3.5 shadow-2xs dark:border-rose-900/50 dark:bg-zinc-900">
          <div className="flex items-center justify-between gap-1.5">
            <span className="truncate text-[11px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
              Share ({summary.involvedCount})
            </span>
            <Receipt className="h-3.5 w-3.5 shrink-0 text-rose-500" />
          </div>
          <p className="mt-1.5 truncate font-display text-base font-extrabold tabular-nums text-rose-600 dark:text-rose-400">
            {formatINR(summary.totalInvolvedShare)}
          </p>
        </div>

        <div className="col-span-2 flex items-center justify-between gap-3 rounded-2xl border border-emerald-200/80 bg-white px-3.5 py-3 shadow-2xs dark:border-emerald-900/60 dark:bg-zinc-900">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              Settled Up ({summary.settledCount})
            </p>
            <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-zinc-400">
              Direct repayments sent or received
            </p>
          </div>
          <p className="shrink-0 font-display text-base font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatINR(summary.totalSettledVolume)}
          </p>
        </div>
      </section>

      {/* One-tap quick activity tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
        {quickTabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition cursor-pointer ${
                isActive
                  ? "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                  : "border-slate-200 bg-white text-slate-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold ${
                  isActive
                    ? "bg-white/20 text-white"
                    : "bg-slate-100 text-slate-600 dark:bg-zinc-800 dark:text-zinc-300"
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search + Filter + Export row */}
      <div className="flex items-center gap-2 rounded-2xl border border-slate-200/90 bg-white p-2.5 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search bills, groups, payers..."
            value={searchQuery}
            onChange={(event) => onSearchChange(event.target.value)}
            className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-indigo-500 focus:bg-white dark:border-zinc-800 dark:bg-zinc-950 dark:text-white dark:placeholder:text-zinc-500"
          />
        </div>
        {(activeFilterCount > 0 || searchQuery.trim() !== "") && (
          <button
            type="button"
            aria-label="Reset filters and search"
            onClick={onResetFilters}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 dark:border-zinc-800 dark:text-zinc-300 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          onClick={onOpenFilters}
          aria-label="Open filters"
          className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold cursor-pointer ${
            activeFilterCount > 0
              ? "border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
              : "border-slate-200 text-slate-700 dark:border-zinc-800 dark:text-zinc-200"
          }`}
        >
          <SlidersHorizontal className="h-4 w-4" />
          <span>Filter</span>
          {activeFilterCount > 0 && (
            <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-indigo-600 px-1 text-[10px] text-white">
              {activeFilterCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={onExportCsv}
          aria-label="Export CSV"
          title="Export CSV"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-zinc-800 dark:text-zinc-200 cursor-pointer"
        >
          <Download className="h-4 w-4" />
        </button>
      </div>

      {activeFilters.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {activeFilters.map((filter) => (
            <span
              key={filter}
              className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300"
            >
              {filter}
            </span>
          ))}
        </div>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
        {filteredTransactions.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <Receipt className="mx-auto h-9 w-9 text-slate-400" />
            <h2 className="mt-3 text-base font-bold text-slate-900 dark:text-white">
              No transactions found
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
              Try changing your search or filters.
            </p>
            {(activeFilterCount > 0 || searchQuery.trim() !== "") && (
              <button
                type="button"
                onClick={onResetFilters}
                className="mt-4 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-indigo-700 dark:border-zinc-700 dark:text-indigo-300"
              >
                Reset filters
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-zinc-800">
            {filteredTransactions.map((transaction) => {
              const isSettlement = transaction.kind === "SETTLEMENT";
              const isSettled = isSettlement || transaction.status === "COMPLETED";
              const isExpanded = expandedId === transaction.id;
              const impactClass =
                isSettled || transaction.netImpact > 0
                  ? "text-emerald-700 dark:text-emerald-300"
                  : transaction.netImpact < 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-slate-700 dark:text-zinc-200";

              return (
                <article key={transaction.id}>
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => onToggleExpanded(transaction.id)}
                    className="flex w-full items-center gap-3 px-3.5 py-3.5 text-left"
                  >
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        isSettlement
                          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                          : transaction.paidByYou
                            ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300"
                            : "bg-rose-50 text-rose-600 dark:bg-rose-950 dark:text-rose-400"
                      }`}
                    >
                      {isSettlement ? (
                        <ArrowLeftRight className="h-5 w-5" />
                      ) : transaction.paidByYou ? (
                        <ArrowUpRight className="h-5 w-5" />
                      ) : (
                        <ArrowDownLeft className="h-5 w-5" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-bold text-slate-900 dark:text-white">
                          {transaction.title}
                        </span>
                        <span className={`shrink-0 text-sm font-extrabold tabular-nums ${impactClass}`}>
                          {transaction.netImpact > 0
                            ? `+${formatINR(transaction.netImpact)}`
                            : transaction.netImpact < 0
                              ? `-${formatINR(Math.abs(transaction.netImpact))}`
                              : formatINR(transaction.totalAmount)}
                        </span>
                      </span>
                      <span className="mt-1 flex min-w-0 items-center gap-2">
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                            isSettlement
                              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                              : transaction.paidByYou
                                ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300"
                                : "bg-rose-50 text-rose-600 dark:bg-rose-950 dark:text-rose-400"
                          }`}
                        >
                          {isSettlement
                            ? transaction.netImpact > 0
                              ? "Received"
                              : "Settled"
                            : transaction.paidByYou
                              ? "Paid by you"
                              : "Involved"}
                        </span>
                        <span className="truncate text-xs text-slate-600 dark:text-zinc-400">
                          {transaction.groupName} · {formatMobileDate(transaction.date)}
                        </span>
                      </span>
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                        isExpanded ? "rotate-180 text-indigo-600" : ""
                      }`}
                    />
                  </button>

                  {isExpanded && (
                    <div className="space-y-3 px-3.5 pb-3.5">
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-zinc-950">
                        <span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-slate-800 dark:text-zinc-200">
                          <FolderKanban className="h-4 w-4 shrink-0 text-indigo-500" />
                          <span className="truncate">
                            {transaction.groupName} · {transaction.category}
                          </span>
                        </span>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 text-xs font-bold ${
                            transaction.status === "COMPLETED"
                              ? "text-emerald-700 dark:text-emerald-300"
                              : "text-amber-700 dark:text-amber-300"
                          }`}
                        >
                          {transaction.status === "COMPLETED" ? (
                            <CheckCircle2 className="h-4 w-4" />
                          ) : (
                            <Clock className="h-4 w-4" />
                          )}
                          {transaction.status}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          ["Total bill", formatINR(transaction.totalAmount)],
                          ["Your share", isSettlement ? "—" : formatINR(transaction.yourShare)],
                          [
                            "Paid by",
                            transaction.paidBy +
                              (transaction.paidByYou && transaction.paidByYouAmount !== undefined
                                ? ` (${formatINR(transaction.paidByYouAmount)})`
                                : ""),
                          ],
                          [
                            "Net effect",
                            isSettlement
                              ? transaction.netImpact > 0
                                ? `Received ${formatINR(transaction.netImpact)}`
                                : `Paid ${formatINR(Math.abs(transaction.netImpact))}`
                              : transaction.netImpact >= 0
                                ? `You lent ${formatINR(transaction.netImpact)}`
                                : `You owe ${formatINR(Math.abs(transaction.netImpact))}`,
                          ],
                        ].map(([label, value]) => (
                          <div
                            key={label}
                            className="min-w-0 rounded-xl border border-slate-200/80 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-900"
                          >
                            <p className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                              {label}
                            </p>
                            <p className="mt-1 break-words text-sm font-bold text-slate-900 tabular-nums dark:text-white">
                              {value}
                            </p>
                          </div>
                        ))}
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-zinc-400">
                        <span>Date: {formatMobileDate(transaction.date)}</span>
                        <span>Via: {transaction.paymentMethod}</span>
                        {transaction.splitType && <span>Split: {transaction.splitType}</span>}
                        {transaction.referenceId && <span>Ref: {transaction.referenceId}</span>}
                      </div>
                      {transaction.notes && (
                        <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-sm italic text-slate-600 dark:bg-zinc-950 dark:text-zinc-300">
                          {transaction.notes}
                        </p>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
