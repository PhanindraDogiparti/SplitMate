import { useState } from "react";
import {
  ArrowLeftRight,
  Car,
  Film,
  Receipt,
  RotateCcw,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Utensils,
  Wallet,
  X,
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
  status: "ACTIVE" | "COMPLETED" | "PENDING" | "DELETED";
  isDeleted?: boolean;
  date: string;
  notes?: string;
}

interface TransactionSummary {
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

function formatActivityTime(raw: string): string {
  if (!raw) return "";
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  const diffMs = Date.now() - parsed.getTime();
  const days = Math.floor(diffMs / 86_400_000);
  const timeStr = parsed.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  if (days === 0) return `Today, ${timeStr}`;
  if (days === 1) return `Yesterday, ${timeStr}`;
  if (days > 1 && days < 7) return `${days} days ago, ${timeStr}`;
  return parsed.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function getCategoryIcon(tx: LedgerEntry) {
  if (tx.kind === "SETTLEMENT") return ArrowLeftRight;
  const cat = (tx.category || "").toLowerCase();
  if (cat.includes("food") || cat.includes("dinner") || cat.includes("lunch")) return Utensils;
  if (cat.includes("shop") || cat.includes("market") || cat.includes("grocer")) return ShoppingBag;
  if (cat.includes("transport") || cat.includes("cab") || cat.includes("petrol") || cat.includes("fuel")) return Car;
  if (cat.includes("movie") || cat.includes("entertain")) return Film;
  return Receipt;
}

export default function TransactionMobilePage({
  filteredTransactions,
  activeFilterCount,
  searchQuery,
  onSearchChange,
  onResetFilters,
  onOpenFilters,
  expandedId,
  onToggleExpanded,
}: TransactionMobilePageProps) {
  const [searchOpen, setSearchOpen] = useState(false);

  return (
    <div className="space-y-3 pb-16 sm:hidden">
      {/* HEADER ROW: "Recent activity" + Search & Filter */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
          Recent activity
        </h2>
        <div className="flex items-center gap-1">
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={onResetFilters}
              className="flex h-8 w-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:text-zinc-400 cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setSearchOpen((prev) => !prev);
              if (searchOpen) onSearchChange("");
            }}
            aria-label="Search activity"
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 dark:text-zinc-300 cursor-pointer"
          >
            {searchOpen ? <X className="h-4.5 w-4.5" /> : <Search className="h-4.5 w-4.5" />}
          </button>
          <button
            type="button"
            onClick={onOpenFilters}
            aria-label="Filter activity"
            className={`relative flex h-8 w-8 items-center justify-center rounded-full cursor-pointer ${
              activeFilterCount > 0
                ? "bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300"
                : "text-slate-600 hover:bg-slate-100 dark:text-zinc-300"
            }`}
          >
            <SlidersHorizontal className="h-4.5 w-4.5" />
            {activeFilterCount > 0 && (
              <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-purple-600" />
            )}
          </button>
        </div>
      </div>

      {searchOpen && (
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            autoFocus
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search expense, group, or friend..."
            className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pr-9 pl-10 text-sm outline-none focus:border-purple-600 focus:bg-white dark:border-zinc-800 dark:bg-zinc-900"
          />
        </div>
      )}

      {/* VERTICAL ACTIVITY FEED (MATCHING SCREENSHOT 1) */}
      {filteredTransactions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 py-10 text-center dark:border-zinc-800">
          <Wallet className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-2 text-sm font-bold text-slate-800 dark:text-white">No activity yet</p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
            Expenses and settlements across your groups will appear here.
          </p>
        </div>
      ) : (
        <div className="-mx-3 divide-y divide-slate-100 dark:divide-zinc-800/80">
          {filteredTransactions.map((tx, idx) => {
            const Icon = getCategoryIcon(tx);
            const isExpanded = expandedId === tx.id;
            const isSettlement = tx.kind === "SETTLEMENT";
            const isDeleted = Boolean(tx.isDeleted || tx.status === "DELETED");

            return (
              <div
                key={tx.id}
                onClick={() => onToggleExpanded(tx.id)}
                className={`px-3.5 py-3.5 transition active:bg-slate-100/70 cursor-pointer ${
                  idx % 2 === 0
                    ? "bg-purple-50/35 dark:bg-purple-950/10"
                    : "bg-white dark:bg-zinc-950"
                }`}
              >
                <div className="flex items-start gap-3.5">
                  {/* LEFT SQUARE CATEGORY ICON + SMALL BADGE */}
                  <div className="relative mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-white text-slate-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
                    <Icon className="h-5 w-5 stroke-[1.7]" />
                    <span
                      className={`absolute -right-1 -bottom-1 h-4 w-4 rounded-full ring-2 ring-white dark:ring-zinc-950 ${
                        isDeleted
                          ? "bg-rose-700"
                          : isSettlement
                            ? "bg-emerald-600"
                            : "bg-purple-700"
                      }`}
                    />
                  </div>

                  {/* RIGHT CONTENT */}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm leading-snug text-slate-800 dark:text-zinc-100">
                      <span className="font-bold">{tx.paidByYou ? "You" : tx.paidBy}</span>{" "}
                      {isDeleted ? "deleted" : isSettlement ? "recorded settlement" : "added"}{" "}
                      <span className={`font-bold ${isDeleted ? "line-through text-slate-400 dark:text-zinc-500" : ""}`}>
                        &ldquo;{tx.title}&rdquo;
                      </span>{" "}
                      in <span className="font-bold">&ldquo;{tx.groupName}&rdquo;</span>.
                    </p>

                    <p
                      className={`mt-0.5 text-xs font-semibold tabular-nums ${
                        isDeleted
                          ? "line-through text-orange-600/80 dark:text-orange-400/80"
                          : tx.netImpact > 0.01
                            ? "text-emerald-600 dark:text-emerald-400"
                            : tx.netImpact < -0.01
                              ? "text-orange-600 dark:text-orange-400"
                              : "text-slate-500 dark:text-zinc-400"
                      }`}
                    >
                      {isDeleted
                        ? `Deleted (${formatINR(tx.totalAmount)})`
                        : tx.netImpact > 0.01
                          ? `You get back ${formatINR(tx.netImpact)}`
                          : tx.netImpact < -0.01
                            ? `You owe ${formatINR(Math.abs(tx.netImpact))}`
                            : "You do not owe anything"}
                    </p>

                    <p className="mt-0.5 text-[11px] text-slate-400 dark:text-zinc-500">
                      {formatActivityTime(tx.date)}
                    </p>

                    {isExpanded && (
                      <div className="mt-2.5 grid grid-cols-3 gap-2 rounded-xl border border-slate-200/80 bg-white p-2.5 text-[11px] dark:border-zinc-800 dark:bg-zinc-900">
                        <div>
                          <p className="text-slate-400">Total Bill</p>
                          <p className="font-bold tabular-nums text-slate-900 dark:text-white">
                            {formatINR(tx.totalAmount)}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-400">Your Share</p>
                          <p className="font-bold tabular-nums text-slate-900 dark:text-white">
                            {formatINR(tx.yourShare)}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-400">Mode</p>
                          <p className="truncate font-bold text-slate-700 dark:text-zinc-200">
                            {tx.paymentMethod || "UPI"}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
