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
    <div className="animate-page-enter space-y-4">
      {/* 4-CARD PASTEL SUMMARY (MATCHING ANALYTICS REFERENCE) */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-3xl bg-[#e6f7f1] p-4 dark:bg-emerald-950/40">
          <div className="flex items-center justify-between text-[11px] font-bold text-[#0f2924]/80 dark:text-emerald-300">
            <span>Paid till now</span>
            <Wallet className="h-4 w-4 text-[#0f2924] dark:text-emerald-400" />
          </div>
          <p className="mt-1.5 font-display text-lg font-extrabold tabular-nums text-[#0f2924] sm:text-xl dark:text-white">
            {txLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : formatCurrency(paidTillNow)}
          </p>
        </div>

        <div className="rounded-3xl bg-[#ede9fe] p-4 dark:bg-purple-950/35">
          <div className="flex items-center justify-between text-[11px] font-bold text-purple-900/80 dark:text-purple-300">
            <span>Received till date</span>
            <CheckCircle2 className="h-4 w-4 text-purple-800 dark:text-purple-400" />
          </div>
          <p className="mt-1.5 font-display text-lg font-extrabold tabular-nums text-purple-950 sm:text-xl dark:text-white">
            {txLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : formatCurrency(receivedTillDate)}
          </p>
        </div>

        <div className="rounded-3xl bg-[#d9f3ea] p-4 dark:bg-teal-950/40">
          <div className="flex items-center justify-between text-[11px] font-bold text-emerald-900/80 dark:text-emerald-300">
            <span>You will receive</span>
            <ArrowDownLeft className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
          </div>
          <p className="mt-1.5 font-display text-lg font-extrabold tabular-nums text-emerald-900 sm:text-xl dark:text-emerald-300">
            {formatCurrency(toReceiveYet)}
          </p>
        </div>

        <div className="rounded-3xl bg-[#ffedd5] p-4 dark:bg-orange-950/35">
          <div className="flex items-center justify-between text-[11px] font-bold text-orange-900/80 dark:text-orange-300">
            <span>You need to give</span>
            <ArrowUpRight className="h-4 w-4 text-orange-600 dark:text-orange-400" />
          </div>
          <p className="mt-1.5 font-display text-lg font-extrabold tabular-nums text-orange-900 sm:text-xl dark:text-orange-300">
            {formatCurrency(toPayYet)}
          </p>
        </div>
      </div>

      {/* GROUP-WISE SPEND CHART */}
      {chartData.length > 0 && (
        <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-sm font-extrabold text-[#0f2924] dark:text-white">
              Group-wise Spend vs Your Share
            </h3>
            <div className="flex items-center gap-3 text-[11px] font-semibold">
              <span className="flex items-center gap-1 text-slate-500">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#0f2924] dark:bg-emerald-500" />
                Total
              </span>
              <span className="flex items-center gap-1 text-slate-500">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#45c4b0]" />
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
                <Bar dataKey="Group Total" fill="#0f2924" radius={[6, 6, 0, 0]} />
                <Bar dataKey="Your Share" fill="#45c4b0" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* GROUP-WISE AMOUNTS LIST */}
      {groups.length > 0 && (
        <div className="divide-y divide-slate-100 rounded-3xl border border-slate-200/80 bg-white shadow-2xs dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="px-4 py-3">
            <h3 className="font-display text-xs font-bold uppercase tracking-wider text-slate-500">
              Group-wise Breakdown
            </h3>
          </div>
          {groups.map((g) => {
            const bal = g.members.find((m) => m.isCurrentUser)?.netBalance ?? 0;
            const sharePct = g.totalSpend > 0 ? Math.min(100, Math.round((g.myTotalShare / g.totalSpend) * 100)) : 0;
            return (
              <div key={g.id} className="space-y-1.5 px-4 py-3 text-xs">
                <div className="flex items-center justify-between gap-3">
                  <p className="truncate font-bold text-[#0f2924] dark:text-white">{g.name}</p>
                  <span
                    className={`shrink-0 font-bold tabular-nums ${
                      bal > 0.01
                        ? "text-emerald-700 dark:text-emerald-400"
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
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-800">
                  <div
                    className="animate-bar-grow h-full rounded-full bg-[#45c4b0]"
                    style={{ width: `${sharePct}%` }}
                  />
                </div>
                <p className="text-[11px] text-slate-500 tabular-nums">
                  Your share: {formatCurrency(g.myTotalShare, g.currency)} ({sharePct}%) · Total: {formatCurrency(g.totalSpend, g.currency)}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
