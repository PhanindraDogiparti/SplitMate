import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowDownLeft, ArrowUpRight, CheckCircle2, Loader2, Wallet } from "lucide-react";

const API_BASE_URL = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

interface GroupChartInput {
  id: string;
  name: string;
  currency: string;
  totalSpend: number;
  myTotalShare: number;
  members: Array<{ isCurrentUser: boolean; netBalance: number }>;
}

interface OverviewChartsPanelProps {
  groups: GroupChartInput[];
  toReceiveYet: number;
  toPayYet: number;
  formatCurrency: (value: number, currency?: string) => string;
}

interface TxRecord {
  kind?: string;
  paidByYou?: boolean;
  paidByYouAmount?: number;
  totalAmount?: number;
  netImpact?: number;
  status?: string;
}

function getAuthHeaders(): HeadersInit {
  const token = localStorage.getItem("splitmate_token");
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export default function OverviewChartsPanel({
  groups,
  toReceiveYet,
  toPayYet,
  formatCurrency,
}: OverviewChartsPanelProps) {
  const [txLoading, setTxLoading] = useState(true);
  const [paidTillNow, setPaidTillNow] = useState(0);
  const [receivedTillDate, setReceivedTillDate] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function loadTotals() {
      setTxLoading(true);
      try {
        const res = await fetch(`${API_BASE_URL}/api/v1/transactions`, {
          headers: getAuthHeaders(),
        });
        if (!res.ok) return;
        const payload = await res.json().catch(() => ({}));
        const rows: TxRecord[] = Array.isArray(payload?.data)
          ? payload.data
          : Array.isArray(payload)
            ? payload
            : [];

        let totalPaid = 0;
        let totalReceived = 0;
        rows.forEach((tx) => {
          const kind = String(tx.kind || "EXPENSE").toUpperCase();
          if (kind === "SETTLEMENT") {
            const impact = Number(tx.netImpact) || 0;
            if (impact > 0) {
              totalReceived += impact;
            } else if (impact < 0) {
              totalPaid += Math.abs(impact);
            }
          } else if (tx.paidByYou) {
            totalPaid += Number(tx.paidByYouAmount ?? tx.totalAmount ?? 0);
          }
        });

        if (!cancelled) {
          setPaidTillNow(Math.round(totalPaid * 100) / 100);
          setReceivedTillDate(Math.round(totalReceived * 100) / 100);
        }
      } finally {
        if (!cancelled) setTxLoading(false);
      }
    }
    void loadTotals();
    return () => {
      cancelled = true;
    };
  }, [groups.length]);

  const chartData = useMemo(
    () =>
      groups.slice(0, 8).map((g) => ({
        name: g.name.length > 10 ? `${g.name.slice(0, 9)}…` : g.name,
        fullName: g.name,
        "Group Total": Math.round(g.totalSpend * 100) / 100,
        "Your Share": Math.round(g.myTotalShare * 100) / 100,
      })),
    [groups],
  );

  return (
    <div className="space-y-4">
      {/* 4-CARD SUMMARY: PAID, RECEIVED, TO RECEIVE, TO PAY */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Paid till now</span>
            <Wallet className="h-3.5 w-3.5 text-purple-700 dark:text-purple-400" />
          </div>
          <p className="mt-1 font-display text-base font-extrabold tabular-nums text-purple-700 sm:text-lg dark:text-purple-400">
            {txLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : formatCurrency(paidTillNow)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Received till date</span>
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
          </div>
          <p className="mt-1 font-display text-base font-extrabold tabular-nums text-emerald-600 sm:text-lg dark:text-emerald-400">
            {txLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : formatCurrency(receivedTillDate)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>To receive yet</span>
            <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-600" />
          </div>
          <p className="mt-1 font-display text-base font-extrabold tabular-nums text-emerald-600 sm:text-lg dark:text-emerald-400">
            {formatCurrency(toReceiveYet)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>Should pay yet</span>
            <ArrowUpRight className="h-3.5 w-3.5 text-orange-600" />
          </div>
          <p className="mt-1 font-display text-base font-extrabold tabular-nums text-orange-600 sm:text-lg dark:text-orange-400">
            {formatCurrency(toPayYet)}
          </p>
        </div>
      </div>

      {/* GROUP-WISE SPEND CHART */}
      {chartData.length > 0 && (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Group-wise Spend vs Your Share
            </h3>
            <div className="flex items-center gap-3 text-[11px] font-semibold">
              <span className="flex items-center gap-1 text-slate-500">
                <span className="h-2.5 w-2.5 rounded-xs bg-purple-700" />
                Total
              </span>
              <span className="flex items-center gap-1 text-slate-500">
                <span className="h-2.5 w-2.5 rounded-xs bg-purple-300" />
                Your Share
              </span>
            </div>
          </div>

          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(value) => formatCurrency(Number(value) || 0)}
                  contentStyle={{
                    borderRadius: "12px",
                    border: "1px solid #e2e8f0",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="Group Total" fill="#6d28d9" radius={[6, 6, 0, 0]} />
                <Bar dataKey="Your Share" fill="#c4b5fd" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* GROUP-WISE AMOUNTS LIST */}
      {groups.length > 0 && (
        <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="px-4 py-2.5">
            <h3 className="font-display text-xs font-bold uppercase tracking-wider text-slate-500">
              Group-wise Breakdown
            </h3>
          </div>
          {groups.map((g) => {
            const bal = g.members.find((m) => m.isCurrentUser)?.netBalance ?? 0;
            return (
              <div key={g.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-bold text-slate-900 dark:text-white">{g.name}</p>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    Your share: {formatCurrency(g.myTotalShare, g.currency)} · Total: {formatCurrency(g.totalSpend, g.currency)}
                  </p>
                </div>
                <span
                  className={`shrink-0 font-bold tabular-nums ${
                    bal > 0.01
                      ? "text-emerald-600 dark:text-emerald-400"
                      : bal < -0.01
                        ? "text-orange-600 dark:text-orange-400"
                        : "text-slate-400"
                  }`}
                >
                  {bal > 0.01
                    ? `+${formatCurrency(bal, g.currency)}`
                    : bal < -0.01
                      ? `-${formatCurrency(Math.abs(bal), g.currency)}`
                      : "Settled"}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
