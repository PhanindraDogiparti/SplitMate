import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Check,
  CheckCircle2,
  HandCoins,
  Link2,
  Plus,
  Sparkles,
  Tag,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import GroupBillsSection, {
  type GroupExpenseItem,
} from "../components/GroupBillsSection";
import GroupSettlementSection, {
  type CompletedSettlementItem,
  type PendingTransferItem,
} from "../components/GroupSettlementSection";

type MobileTab = "SETTLE" | "EXPENSES" | "MEMBERS";

interface GroupMember {
  id: string;
  name: string;
  email: string;
  upiId?: string;
  isCurrentUser: boolean;
  role: "ADMIN" | "MEMBER";
  netBalance: number;
}

interface GroupDetailMobilePageProps {
  groupId: string;
  groupType: string;
  customTypeLabel?: string;
  simplifyDebts: boolean;
  copiedLink: boolean;
  members: GroupMember[];
  expenses: GroupExpenseItem[];
  filteredExpenses: GroupExpenseItem[];
  settlements: CompletedSettlementItem[];
  pendingTransfers: PendingTransferItem[];
  memberSettlementStats: Record<string, { paidOut: number; received: number }>;
  currentUserMemberId?: string;
  currencyCode: string;
  totalActivityCount: number;
  pendingTransferCount: number;
  totalGroupSpend: number;
  personalGroupSpend: number;
  totalGroupSettled: number;
  myNetBalance: number;
  isGroupCreator: boolean;
  expenseFilter: "ALL" | "PENDING" | "COMPLETED";
  expenseSort: "RECENT" | "AMOUNT_DESC" | "AMOUNT_ASC" | "MY_SHARE_DESC";
  searchExpense: string;
  activeFilterCount: number;
  nowMs: number;
  reopenWindowMs: number;
  recentlySettledIds: Record<string, boolean>;
  formatINR: (value: number, currency?: string) => string;
  onCopyInvite: () => void;
  onToggleSimplifyDebts: () => void;
  onSearchChange: (value: string) => void;
  onOpenFilterModal: () => void;
  onResetFilters: () => void;
  onEditExpense: (expense: GroupExpenseItem) => void;
  onToggleExpenseSettled: (expense: GroupExpenseItem) => void;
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
  onOpenMembers: () => void;
  onLeaveGroup: () => void;
}

export default function GroupDetailMobilePage({
  groupId,
  groupType,
  customTypeLabel,
  simplifyDebts,
  copiedLink,
  members,
  expenses,
  filteredExpenses,
  settlements,
  pendingTransfers,
  memberSettlementStats,
  currentUserMemberId,
  currencyCode,
  totalActivityCount,
  pendingTransferCount,
  totalGroupSpend,
  personalGroupSpend,
  totalGroupSettled,
  myNetBalance,
  isGroupCreator,
  expenseFilter,
  expenseSort,
  searchExpense,
  activeFilterCount,
  nowMs,
  reopenWindowMs,
  recentlySettledIds,
  formatINR,
  onCopyInvite,
  onToggleSimplifyDebts,
  onSearchChange,
  onOpenFilterModal,
  onResetFilters,
  onEditExpense,
  onToggleExpenseSettled,
  onError,
  onApplySettlement,
  onOpenMembers,
  onLeaveGroup,
}: GroupDetailMobilePageProps) {
  const [activeTab, setActiveTab] = useState<MobileTab>("EXPENSES");

  return (
    <div className="space-y-3.5 pb-20 lg:hidden">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="inline-flex h-8 items-center gap-1 rounded-full bg-indigo-100 px-2.5 text-xs font-bold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200">
              {groupType === "CUSTOM" && <Tag className="h-3 w-3" />}
              <span className="truncate">
                {groupType === "CUSTOM" && customTypeLabel ? customTypeLabel : groupType}
              </span>
            </span>
            <span className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2.5 text-xs font-semibold text-slate-700 dark:bg-zinc-800 dark:text-zinc-200">
              <Users className="h-3.5 w-3.5" />
              {members.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onCopyInvite}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-semibold text-slate-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
          >
            {copiedLink ? (
              <Check className="h-4 w-4 text-emerald-600" />
            ) : (
              <Link2 className="h-4 w-4" />
            )}
            {copiedLink ? "Copied" : "Invite"}
          </button>
        </div>

        <div className="mt-4">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
            Your net position
          </p>
          {Math.abs(myNetBalance) < 0.01 ? (
            <div className="mt-1 flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-5 w-5" />
              <span className="text-lg font-extrabold">All settled up</span>
            </div>
          ) : myNetBalance > 0 ? (
            <p className="mt-1 text-2xl font-black tabular-nums text-emerald-600 dark:text-emerald-400">
              +{formatINR(myNetBalance, currencyCode)}
            </p>
          ) : (
            <p className="mt-1 text-2xl font-black tabular-nums text-rose-600 dark:text-rose-400">
              {formatINR(Math.abs(myNetBalance), currencyCode)}
            </p>
          )}
          {Math.abs(myNetBalance) >= 0.01 && (
            <p
              className={`mt-0.5 text-sm font-semibold ${
                myNetBalance > 0
                  ? "text-emerald-700 dark:text-emerald-300"
                  : "text-rose-700 dark:text-rose-300"
              }`}
            >
              {myNetBalance > 0 ? "Friends owe you" : "You need to pay"}
            </p>
          )}
        </div>

        <div className="mt-4 grid grid-cols-3 divide-x divide-slate-200 rounded-xl border border-slate-200 bg-slate-50 py-2 dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-950">
          {[
            ["Total", totalGroupSpend, "text-slate-900 dark:text-white"],
            ["Your share", personalGroupSpend, "text-indigo-600 dark:text-indigo-400"],
            ["Settled", totalGroupSettled, "text-emerald-600 dark:text-emerald-400"],
          ].map(([label, amount, color]) => (
            <div key={label} className="min-w-0 px-1.5 text-center">
              <p className="truncate text-[11px] font-bold uppercase text-slate-500 dark:text-zinc-400">
                {label}
              </p>
              <p className={`mt-1 break-all text-xs font-extrabold tabular-nums ${color}`}>
                {formatINR(Number(amount), currencyCode)}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <Link
            to={`/expenses?groupId=${groupId}`}
            className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 text-sm font-bold text-white shadow-xs"
          >
            <Plus className="h-4 w-4" />
            Add expense
          </Link>
          <button
            type="button"
            onClick={() => setActiveTab("SETTLE")}
            className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-emerald-500 bg-emerald-600 px-3 text-sm font-bold text-white"
          >
            <HandCoins className="h-4 w-4" />
            Settle ({pendingTransferCount})
          </button>
        </div>
        <button
          type="button"
          onClick={onToggleSimplifyDebts}
          className={`mt-2 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border text-sm font-semibold ${
            simplifyDebts
              ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-200"
              : "border-slate-300 bg-slate-50 text-slate-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
          }`}
        >
          <Sparkles className="h-4 w-4" />
          Simplify debts: {simplifyDebts ? "On" : "Off"}
        </button>
      </section>

      <nav
        aria-label="Group sections"
        className="sticky top-14 z-20 grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 backdrop-blur-md dark:border-zinc-800 dark:bg-zinc-900"
      >
        {[
          { id: "EXPENSES" as const, label: `Transactions (${totalActivityCount})` },
          { id: "SETTLE" as const, label: `Settle (${pendingTransferCount})` },
          { id: "MEMBERS" as const, label: `Members (${members.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`min-h-11 rounded-lg px-1 text-xs font-bold transition ${
              activeTab === tab.id
                ? "bg-white text-indigo-700 shadow-xs dark:bg-zinc-800 dark:text-white"
                : "text-slate-600 dark:text-zinc-300"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      <GroupBillsSection
        groupId={groupId}
        mobileTab={activeTab}
        currencyCode={currencyCode}
        currentUserMemberId={currentUserMemberId}
        expensesList={expenses}
        filteredExpenses={filteredExpenses}
        settlementsList={settlements}
        expenseFilter={expenseFilter}
        expenseSort={expenseSort}
        searchExpense={searchExpense}
        activeFilterCount={activeFilterCount}
        nowMs={nowMs}
        reopenWindowMs={reopenWindowMs}
        recentlySettledIds={recentlySettledIds}
        formatINR={formatINR}
        onSearchChange={onSearchChange}
        onOpenFilterModal={onOpenFilterModal}
        onResetFilters={onResetFilters}
        onEditExpense={onEditExpense}
        onToggleExpenseSettled={onToggleExpenseSettled}
      />

      <GroupSettlementSection
        mobileTab={activeTab}
        currencyCode={currencyCode}
        currentUserMemberId={currentUserMemberId}
        membersList={members}
        pendingTransfers={pendingTransfers}
        formatINR={formatINR}
        onError={onError}
        onApplySettlement={onApplySettlement}
      />

      <section
        className={`space-y-3 ${
          activeTab === "MEMBERS" ? "block" : "hidden"
        }`}
      >
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
              <Users className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
              Members ({members.length})
            </h2>
            {isGroupCreator && (
              <button
                type="button"
                onClick={onOpenMembers}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-indigo-600 px-3 text-sm font-bold text-white"
              >
                <UserPlus className="h-4 w-4" />
                Manage
              </button>
            )}
          </div>

          <div className="mt-3 divide-y divide-slate-100 dark:divide-zinc-800">
            {members.map((member) => {
              const stats = memberSettlementStats[member.id] ?? {
                paidOut: 0,
                received: 0,
              };

              return (
                <div
                  key={member.id}
                  className="flex items-center justify-between gap-2 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                      {member.isCurrentUser ? `${member.name} (You)` : member.name}
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-zinc-400">
                      {member.email}
                    </p>
                    {(stats.paidOut > 0 || stats.received > 0) && (
                      <p className="mt-1 text-xs font-semibold text-slate-600 dark:text-zinc-300">
                        {stats.paidOut > 0 && `Paid ${formatINR(stats.paidOut, currencyCode)}`}
                        {stats.paidOut > 0 && stats.received > 0 && " · "}
                        {stats.received > 0 && `Received ${formatINR(stats.received, currencyCode)}`}
                      </p>
                    )}
                  </div>
                  <span
                    className={`shrink-0 text-right text-sm font-extrabold tabular-nums ${
                      member.netBalance > 0.009
                        ? "text-emerald-600 dark:text-emerald-400"
                        : member.netBalance < -0.009
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-slate-600 dark:text-zinc-300"
                    }`}
                  >
                    {member.netBalance > 0.009
                      ? `+${formatINR(member.netBalance, currencyCode)}`
                      : member.netBalance < -0.009
                        ? `-${formatINR(Math.abs(member.netBalance), currencyCode)}`
                        : "Settled"}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
        <button
          type="button"
          onClick={onLeaveGroup}
          className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 text-sm font-bold text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
        >
          <Trash2 className="h-4 w-4" />
          Leave group
        </button>
      </section>
    </div>
  );
}
