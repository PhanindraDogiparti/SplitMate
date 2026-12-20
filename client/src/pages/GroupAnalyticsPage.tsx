import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { ArrowLeft, BarChart3, Receipt, Scale, Users, Wallet } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import AppLayout from "../components/AppLayout";

interface AnalyticsPayer {
  memberId: string;
  amount: number;
}

interface AnalyticsSplit {
  memberId: string;
  amount: number;
}

interface AnalyticsExpense {
  id: string;
  title: string;
  category: string;
  totalAmount: number;
  yourShare: number;
  paidById?: string;
  payers?: AnalyticsPayer[];
  splits?: AnalyticsSplit[];
  date: string;
}

interface AnalyticsMember {
  id: string;
  name: string;
  isCurrentUser?: boolean;
  netBalance: number;
}

interface AnalyticsSettlement {
  id: string;
  amount: number;
}

interface AnalyticsGroup {
  id: string;
  name: string;
  description: string;
  currency: string;
  budget?: number;
  expenses: AnalyticsExpense[];
  members: AnalyticsMember[];
  completedSettlements: AnalyticsSettlement[];
}

interface CategoryDatum {
  name: string;
  amount: number;
  color: string;
}

interface MonthlyDatum {
  month: string;
  amount: number;
}

interface BalanceDatum {
  id: string;
  name: string;
  balance: number;
}

interface PaidVsShareDatum {
  id: string;
  name: string;
  paid: number;
  share: number;
}

const CHART_COLORS = [
  "#0f2924",
  "#10b981",
  "#f97316",
  "#14b8a6",
  "#0ea5e9",
  "#f59e0b",
  "#64748b",
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isAnalyticsGroup(value: unknown): value is AnalyticsGroup {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.currency === "string" &&
    Array.isArray(value.expenses) &&
    Array.isArray(value.members)
  );
}

function normalizeRawGroup(raw: unknown, fallbackId: string): AnalyticsGroup | null {
  if (!isRecord(raw)) return null;
  const rawMembers = Array.isArray(raw.members) ? raw.members : [];
  const members: AnalyticsMember[] = rawMembers.map((m, idx) => {
    const obj = isRecord(m) ? m : {};
    return {
      id: String(obj.id ?? obj._id ?? `m_${idx}`),
      name: String(obj.name ?? "Member"),
      isCurrentUser: Boolean(obj.isCurrentUser),
      netBalance: Number(obj.netBalance ?? obj.balance ?? 0) || 0,
    };
  });

  const currentUserId = members.find((m) => m.isCurrentUser)?.id ?? "you";
  const rawExpenses = Array.isArray(raw.expenses) ? raw.expenses : [];
  const expenses: AnalyticsExpense[] = rawExpenses.map((e, idx) => {
    const obj = isRecord(e) ? e : {};
    const totalAmount = Number(obj.totalAmount ?? obj.amount ?? 0) || 0;
    const rawPayers = Array.isArray(obj.payers) ? obj.payers : [];
    const rawSplits = Array.isArray(obj.splits) ? obj.splits : [];

    const payers: AnalyticsPayer[] = rawPayers.map((p) => {
      const pObj = isRecord(p) ? p : {};
      return {
        memberId: String(pObj.memberId ?? pObj.member_id ?? ""),
        amount: Number(pObj.amount ?? 0) || 0,
      };
    });

    const splits: AnalyticsSplit[] = rawSplits.map((s) => {
      const sObj = isRecord(s) ? s : {};
      return {
        memberId: String(sObj.memberId ?? sObj.member_id ?? ""),
        amount: Number(sObj.amount ?? 0) || 0,
      };
    });

    const yourShare =
      splits.find((s) => s.memberId === currentUserId)?.amount ??
      (Number(obj.yourShare ?? 0) || 0);

    return {
      id: String(obj.id ?? obj._id ?? `e_${idx}`),
      title: String(obj.title ?? obj.description ?? "Expense"),
      category: String(obj.category ?? "Other"),
      totalAmount,
      yourShare,
      paidById: obj.paidByMemberId
        ? String(obj.paidByMemberId)
        : obj.paidById
          ? String(obj.paidById)
          : payers[0]?.memberId,
      payers,
      splits,
      date: String(obj.date ?? obj.createdAt ?? ""),
    };
  });

  const rawSettlements = Array.isArray(raw.completedSettlements)
    ? raw.completedSettlements
    : Array.isArray(raw.settlements)
      ? raw.settlements
      : [];
  const completedSettlements: AnalyticsSettlement[] = rawSettlements.map((s, idx) => {
    const obj = isRecord(s) ? s : {};
    return {
      id: String(obj.id ?? obj._id ?? `s_${idx}`),
      amount: Number(obj.amount ?? 0) || 0,
    };
  });

  return {
    id: String(raw.id ?? raw._id ?? fallbackId),
    name: String(raw.name ?? "Group"),
    description: String(raw.description ?? "Shared group expenses"),
    currency: String(raw.currency ?? "INR"),
    budget: Number(raw.budget) > 0 ? Number(raw.budget) : undefined,
    members,
    expenses,
    completedSettlements,
  };
}

function formatCurrency(value: number, currency: string): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function parseExpenseDate(dateValue: string): Date | null {
  const normalized = dateValue.trim().toLowerCase();
  const now = new Date();

  if (normalized === "today" || normalized === "just now") return now;
  if (normalized === "yesterday") {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  }

  const parsed = new Date(dateValue);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export default function GroupAnalyticsPage() {
  const { groupId } = useParams<{ groupId: string }>();
  const location = useLocation();
  const routeGroup = isRecord(location.state) ? location.state.group : undefined;
  const [group, setGroup] = useState<AnalyticsGroup | null>(() =>
    isAnalyticsGroup(routeGroup) && routeGroup.id === groupId
      ? normalizeRawGroup(routeGroup, groupId || "")
      : null
  );
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (isAnalyticsGroup(routeGroup) && routeGroup.id === groupId) {
      setGroup(normalizeRawGroup(routeGroup, groupId || ""));
      setLoadError(null);
      return;
    }

    let cancelled = false;

    async function loadGroup() {
      try {
        const saved = localStorage.getItem(`splitmate_group_state_${groupId || "default"}`);
        if (saved) {
          const parsed: unknown = JSON.parse(saved);
          const normalized = normalizeRawGroup(parsed, groupId || "");
          if (normalized && normalized.id === groupId && !cancelled) {
            setGroup(normalized);
            setLoadError(null);
          }
        }
      } catch {
        // Ignore cache parse issues and fetch live
      }

      if (!groupId) return;

      try {
        const token = localStorage.getItem("splitmate_token");
        const res = await fetch(`/api/groups/${groupId}`, {
          credentials: "include",
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const payload = await res.json();
        const rawGroup = isRecord(payload) && isRecord(payload.group) ? payload.group : payload;
        const normalized = normalizeRawGroup(rawGroup, groupId);
        if (normalized && !cancelled) {
          setGroup(normalized);
          setLoadError(null);
        }
      } catch (err) {
        console.error("Failed to fetch group analytics:", err);
        if (!cancelled) {
          setGroup((prev) => {
            if (!prev) {
              setLoadError("Group insights could not be loaded. Open the group and try again.");
            }
            return prev;
          });
        }
      }
    }

    loadGroup();
    return () => {
      cancelled = true;
    };
  }, [groupId, routeGroup]);

  const expenses = group?.expenses ?? [];
  const members = group?.members ?? [];
  const currency = group?.currency ?? "INR";

  const totalSpend = useMemo(
    () => expenses.reduce((sum, expense) => sum + expense.totalAmount, 0),
    [expenses]
  );
  const totalYourShare = useMemo(
    () => expenses.reduce((sum, expense) => sum + expense.yourShare, 0),
    [expenses]
  );
  const totalSettled = useMemo(
    () => (group?.completedSettlements ?? []).reduce((sum, settlement) => sum + settlement.amount, 0),
    [group?.completedSettlements]
  );
  const yourBalance =
    members.find((member) => member.isCurrentUser || member.id === "you")?.netBalance ?? 0;

  const categoryData = useMemo<CategoryDatum[]>(() => {
    const categories = new Map<string, number>();
    expenses.forEach((expense) => {
      const category = expense.category.trim() || "Other";
      categories.set(category, (categories.get(category) ?? 0) + expense.totalAmount);
    });

    return Array.from(categories, ([name, amount], index) => ({
      name,
      amount,
      color: CHART_COLORS[index % CHART_COLORS.length],
    })).sort((a, b) => b.amount - a.amount);
  }, [expenses]);

  const monthlyData = useMemo<MonthlyDatum[]>(() => {
    const monthlyTotals = new Map<string, { month: string; amount: number }>();
    expenses.forEach((expense) => {
      const date = parseExpenseDate(expense.date);
      if (!date) return;

      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
      const month = date.toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
      const current = monthlyTotals.get(key) ?? { month, amount: 0 };
      current.amount += expense.totalAmount;
      monthlyTotals.set(key, current);
    });

    return Array.from(monthlyTotals.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-6)
      .map(([, datum]) => datum);
  }, [expenses]);

  const balanceData = useMemo<BalanceDatum[]>(
    () =>
      [...members]
        .sort((a, b) => Math.abs(b.netBalance) - Math.abs(a.netBalance))
        .map((member) => ({
          id: member.id,
          name: member.isCurrentUser ? `${member.name} (You)` : member.name,
          balance: member.netBalance,
        })),
    [members]
  );

  const paidVsShareData = useMemo<PaidVsShareDatum[]>(() => {
    const map = new Map<string, { id: string; name: string; paid: number; share: number }>();
    members.forEach((m) => {
      map.set(m.id, {
        id: m.id,
        name: m.isCurrentUser ? `${m.name} (You)` : m.name,
        paid: 0,
        share: 0,
      });
    });

    expenses.forEach((exp) => {
      if (exp.payers && exp.payers.length > 0) {
        exp.payers.forEach((p) => {
          const entry = map.get(p.memberId);
          if (entry) entry.paid = Math.round((entry.paid + p.amount) * 100) / 100;
        });
      } else if (exp.paidById) {
        const entry = map.get(exp.paidById);
        if (entry) entry.paid = Math.round((entry.paid + exp.totalAmount) * 100) / 100;
      }

      if (exp.splits && exp.splits.length > 0) {
        exp.splits.forEach((s) => {
          const entry = map.get(s.memberId);
          if (entry) entry.share = Math.round((entry.share + s.amount) * 100) / 100;
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => b.paid - a.paid);
  }, [expenses, members]);

  const backToGroup = groupId ? `/groups/${groupId}` : "/group";

  if (!group) {
    return (
      <AppLayout
        title="Group Insights"
        subtitle="Visual spending, balances & settlement analytics"
        headerActions={
          <Link
            to={backToGroup}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Group
          </Link>
        }
      >
        <div
          role={loadError ? "alert" : "status"}
          className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
        >
          {loadError ?? "Loading group insights…"}
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout
      title="Group Insights"
      subtitle={`${group.name} · Visual breakdown`}
      headerActions={
        <Link
          to={backToGroup}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 sm:px-3 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Back to Group</span>
          <span className="sm:hidden">Group</span>
        </Link>
      }
    >
      <div className="min-w-0 space-y-5 pb-20 sm:pb-6">
        {/* MOBILE TOP BACK HEADER */}
        <div className="flex items-center justify-between gap-2 lg:hidden">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              to={backToGroup}
              aria-label="Back to group"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200/80 bg-white text-[#0f2924] shadow-2xs transition hover:bg-slate-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0">
              <h2 className="truncate font-display text-lg font-extrabold tracking-tight text-[#0f2924] dark:text-white">
                {group.name} Charts
              </h2>
              <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                Visual spending &amp; balances
              </p>
            </div>
          </div>
          <span className="rounded-full bg-[#0f2924] px-2.5 py-1 text-[11px] font-bold text-white dark:bg-emerald-500/20 dark:text-emerald-300">
            {currency}
          </span>
        </div>

        {/* KPI SUMMARY CARDS */}
        <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <div className="min-w-0 rounded-2xl border border-emerald-200/70 bg-[#e6f7f1] p-3.5 shadow-2xs sm:p-5 dark:border-emerald-900/40 dark:bg-emerald-950/30">
            <div className="flex items-center gap-2 text-[#0f2924] dark:text-emerald-300">
              <Receipt className="h-4 w-4 shrink-0" />
              <span className="truncate text-[10px] font-bold uppercase tracking-wider sm:text-xs">
                Group Spend
              </span>
            </div>
            <p className="mt-2 truncate font-display text-base font-extrabold tabular-nums text-[#0f2924] sm:text-2xl dark:text-white">
              {formatCurrency(totalSpend, currency)}
            </p>
            <p className="mt-1 truncate text-[10px] text-emerald-900/70 sm:text-xs dark:text-emerald-300/70">
              {expenses.length} {expenses.length === 1 ? "expense" : "expenses"}
            </p>
          </div>

          <div className="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-2xs sm:p-5 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center gap-2 text-slate-600 dark:text-zinc-300">
              <Wallet className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span className="truncate text-[10px] font-bold uppercase tracking-wider sm:text-xs">
                Your Share
              </span>
            </div>
            <p className="mt-2 truncate font-display text-base font-extrabold tabular-nums text-slate-900 sm:text-2xl dark:text-white">
              {formatCurrency(totalYourShare, currency)}
            </p>
            <p className="mt-1 truncate text-[10px] text-slate-500 sm:text-xs dark:text-zinc-400">
              Across {expenses.length} bills
            </p>
          </div>

          <div className="min-w-0 rounded-2xl border border-orange-200/70 bg-[#ffedd5] p-3.5 shadow-2xs sm:p-5 dark:border-orange-900/40 dark:bg-orange-950/30">
            <div className="flex items-center gap-2 text-orange-800 dark:text-orange-300">
              <BarChart3 className="h-4 w-4 shrink-0" />
              <span className="truncate text-[10px] font-bold uppercase tracking-wider sm:text-xs">
                Settled
              </span>
            </div>
            <p className="mt-2 truncate font-display text-base font-extrabold tabular-nums text-slate-900 sm:text-2xl dark:text-white">
              {formatCurrency(totalSettled, currency)}
            </p>
            <p className="mt-1 truncate text-[10px] text-orange-900/70 sm:text-xs dark:text-orange-300/70">
              {group.completedSettlements.length} payments
            </p>
          </div>

          <div className="min-w-0 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs sm:p-5 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center gap-2 text-slate-600 dark:text-zinc-300">
              <Scale className="h-4 w-4 shrink-0 text-[#0f2924] dark:text-emerald-400" />
              <span className="truncate text-[10px] font-bold uppercase tracking-wider sm:text-xs">
                Your Balance
              </span>
            </div>
            <p
              className={`mt-2 truncate font-display text-base font-extrabold tabular-nums sm:text-2xl ${
                yourBalance > 0.009
                  ? "text-emerald-600 dark:text-emerald-400"
                  : yourBalance < -0.009
                    ? "text-orange-600 dark:text-orange-400"
                    : "text-slate-700 dark:text-zinc-300"
              }`}
            >
              {yourBalance > 0.009
                ? `+${formatCurrency(yourBalance, currency)}`
                : yourBalance < -0.009
                  ? `-${formatCurrency(Math.abs(yourBalance), currency)}`
                  : "Settled"}
            </p>
            <p className="mt-1 truncate text-[10px] text-slate-500 sm:text-xs dark:text-zinc-400">
              {members.length} group members
            </p>
          </div>
        </section>

        {/* BUDGET PROGRESS IF CONFIGURED */}
        {group.budget && group.budget > 0 && (
          <section className="rounded-2xl border border-emerald-200/60 bg-[#e6f7f1] p-4 dark:border-emerald-900/40 dark:bg-emerald-950/30">
            <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
              <span className="inline-flex items-center gap-1.5 font-bold text-[#0f2924] dark:text-emerald-200">
                <Wallet className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                Group Budget ({formatCurrency(group.budget, currency)})
              </span>
              <span
                className={`font-extrabold tabular-nums ${
                  totalSpend > group.budget
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-emerald-700 dark:text-emerald-300"
                }`}
              >
                {totalSpend > group.budget
                  ? `Over by ${formatCurrency(totalSpend - group.budget, currency)}`
                  : `${formatCurrency(group.budget - totalSpend, currency)} remaining`}
              </span>
            </div>
            <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-white/80 dark:bg-zinc-800">
              <div
                className={`h-full rounded-full ${totalSpend > group.budget ? "bg-rose-500" : "bg-emerald-500"}`}
                style={{ width: `${Math.min(100, Math.round((totalSpend / group.budget) * 100))}%` }}
              />
            </div>
          </section>
        )}

        {/* CHARTS GRID */}
        <section className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-2">
          {/* SPEND BY CATEGORY DONUT + BARS */}
          <div className="min-w-0 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-6 dark:border-zinc-800 dark:bg-zinc-900">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Spending by Category
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                Distribution across expense categories
              </p>
            </div>

            {categoryData.length ? (
              <>
                <div className="mt-3 h-56 min-w-0 sm:h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={categoryData}
                        dataKey="amount"
                        nameKey="name"
                        innerRadius="56%"
                        outerRadius="84%"
                        paddingAngle={3}
                      >
                        {categoryData.map((item) => (
                          <Cell key={item.name} fill={item.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value) => formatCurrency(Number(value), currency)} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-2 space-y-2">
                  {categoryData.map((item) => {
                    const pct = Math.min(100, Math.round((item.amount / Math.max(1, totalSpend)) * 100));
                    return (
                      <div key={item.name} className="flex items-center gap-2.5 text-xs">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="w-24 shrink-0 truncate font-semibold text-slate-700 dark:text-zinc-300">
                          {item.name}
                        </span>
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-800">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${pct}%`, backgroundColor: item.color }}
                          />
                        </div>
                        <span className="w-24 shrink-0 text-right font-bold tabular-nums text-slate-900 dark:text-white">
                          {formatCurrency(item.amount, currency)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <p className="mt-5 rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                Add expenses to see a category breakdown.
              </p>
            )}
          </div>

          {/* MONTHLY SPENDING */}
          <div className="min-w-0 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-6 dark:border-zinc-800 dark:bg-zinc-900">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Monthly Spending
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                Group totals across recent months
              </p>
            </div>

            {monthlyData.length ? (
              <div className="mt-4 h-64 min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthlyData} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#94a3b8" opacity={0.25} />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis
                      width={44}
                      tick={{ fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(value: number) =>
                        value >= 1000 ? `${Math.round(value / 1000)}k` : String(value)
                      }
                    />
                    <Tooltip
                      formatter={(value) => formatCurrency(Number(value), currency)}
                      cursor={{ fill: "#10b981", opacity: 0.08 }}
                    />
                    <Bar dataKey="amount" name="Group spend" fill="#0f2924" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="mt-5 rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                Expense dates will appear here once they are available.
              </p>
            )}
          </div>

          {/* PAID VS SHARE BY MEMBER */}
          <div className="min-w-0 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-6 dark:border-zinc-800 dark:bg-zinc-900">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Paid vs Share by Member
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                Compare how much each person paid versus their share
              </p>
            </div>

            {paidVsShareData.length ? (
              <div className="mt-4 h-64 min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={paidVsShareData} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#94a3b8" opacity={0.25} />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(value: string) =>
                        value.length > 10 ? `${value.slice(0, 9)}…` : value
                      }
                    />
                    <YAxis
                      width={44}
                      tick={{ fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(value: number) =>
                        value >= 1000 ? `${Math.round(value / 1000)}k` : String(value)
                      }
                    />
                    <Tooltip formatter={(value) => formatCurrency(Number(value), currency)} />
                    <Legend wrapperStyle={{ fontSize: "12px" }} />
                    <Bar dataKey="paid" name="Paid" fill="#10b981" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="share" name="Share" fill="#f97316" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="mt-5 rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                Add expenses to compare paid vs share.
              </p>
            )}
          </div>

          {/* MEMBER BALANCES DIVERGING CHART + BREAKDOWN */}
          <div className="min-w-0 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-6 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Member Balances
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                  Green = will receive · Orange = needs to give
                </p>
              </div>
              <Users className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            </div>

            {balanceData.length ? (
              <>
                <div className="mt-4 min-w-0" style={{ height: Math.max(180, balanceData.length * 44) }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={balanceData}
                      layout="vertical"
                      margin={{ top: 4, right: 12, bottom: 4, left: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#94a3b8" opacity={0.25} />
                      <XAxis
                        type="number"
                        tick={{ fontSize: 10 }}
                        tickFormatter={(value: number) =>
                          value === 0 ? "0" : `${value > 0 ? "+" : ""}${Math.round(value / 100) / 10}k`
                        }
                      />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={92}
                        tick={{ fontSize: 11 }}
                        tickFormatter={(value: string) =>
                          value.length > 13 ? `${value.slice(0, 12)}…` : value
                        }
                      />
                      <ReferenceLine x={0} stroke="#64748b" />
                      <Tooltip formatter={(value) => formatCurrency(Number(value), currency)} />
                      <Bar dataKey="balance" name="Net balance" radius={[0, 5, 5, 0]}>
                        {balanceData.map((item) => (
                          <Cell
                            key={item.id}
                            fill={
                              item.balance > 0.009
                                ? "#10b981"
                                : item.balance < -0.009
                                  ? "#f97316"
                                  : "#94a3b8"
                            }
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="mt-3 divide-y divide-slate-100 dark:divide-zinc-800">
                  {balanceData.map((item) => (
                    <div key={item.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                      <span className="truncate font-semibold text-slate-800 dark:text-zinc-200">
                        {item.name}
                      </span>
                      <span
                        className={`shrink-0 whitespace-nowrap font-bold tabular-nums ${
                          item.balance > 0.009
                            ? "text-emerald-600 dark:text-emerald-400"
                            : item.balance < -0.009
                              ? "text-orange-600 dark:text-orange-400"
                              : "text-slate-500 dark:text-zinc-400"
                        }`}
                      >
                        {item.balance > 0.009
                          ? `Will receive ${formatCurrency(item.balance, currency)}`
                          : item.balance < -0.009
                            ? `Needs to give ${formatCurrency(Math.abs(item.balance), currency)}`
                            : "Settled up"}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="mt-5 rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                Add members to see the balance breakdown.
              </p>
            )}
          </div>
        </section>
      </div>
    </AppLayout>
  );
}
