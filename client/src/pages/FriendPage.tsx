import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  FolderKanban,
  Handshake,
  Loader2,
  Mail,
  Plus,
  Receipt,
  Scale,
  Search,
  Smartphone,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import AppLayout from "../components/AppLayout";

const API_BASE_URL = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

interface FriendGroupBreakdown {
  groupId?: string;
  groupName: string;
  owesYou: number;
  youOwe: number;
}

interface FriendItem {
  id?: string;
  email: string;
  name: string;
  upiId: string;
  totalOwedToMe: number;
  totalOwedByMe: number;
  sharedGroups: string[];
  groupBreakdowns: FriendGroupBreakdown[];
}

interface GroupMemberSummary {
  id: string;
  name: string;
  email: string;
  isMe: boolean;
  netBalance: number;
}

interface FriendToFriendTransfer {
  id: string;
  fromMemberId?: string;
  toMemberId?: string;
  fromName: string;
  toName: string;
  amount: number;
  groupName: string;
  groupId?: string;
  involvesCurrentUser: boolean;
}

interface GroupSummarySnapshot {
  groupId: string;
  groupName: string;
  totalSpend: number;
  members: GroupMemberSummary[];
}

const formatINR = (value: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);

function getAuthHeaders(): HeadersInit {
  const token = localStorage.getItem("splitmate_token");
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function getCurrentUserEmail(): string {
  try {
    const user = JSON.parse(localStorage.getItem("splitmate_user") || "{}");
    return typeof user.email === "string" ? user.email.trim().toLowerCase() : "";
  } catch {
    return "";
  }
}

export default function FriendsPage() {
  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [groupTransfers, setGroupTransfers] = useState<FriendToFriendTransfer[]>([]);
  const [groupSummaries, setGroupSummaries] = useState<Record<string, GroupSummarySnapshot>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // UI & Filter States
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<"FRIENDS" | "TRANSFERS">("FRIENDS");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);

  // Add Friend State
  const [inviteEmail, setInviteEmail] = useState("");
  const [addingFriend, setAddingFriend] = useState(false);

  // Quick 1-on-1 Split State
  const [quickSplit, setQuickSplit] = useState({
    open: false,
    friendEmail: "",
    title: "",
    amount: "",
    paidBy: "ME" as "ME" | "FRIEND",
    saving: false,
  });

  // Fetch data (supports silent background refresh without spinner flash)
  const fetchAllData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);

    try {
      const headers = getAuthHeaders();
      const [friendsRes, groupsRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/v1/friends`, { headers, cache: "no-store" }),
        fetch(`${API_BASE_URL}/api/v1/groups`, { headers, cache: "no-store" }).catch(() => null),
      ]);

      const friendsPayload = friendsRes.ok ? await friendsRes.json().catch(() => ({})) : {};
      const rawFriends: any[] = Array.isArray(friendsPayload?.data?.friends)
        ? friendsPayload.data.friends
        : Array.isArray(friendsPayload?.data)
          ? friendsPayload.data
          : Array.isArray(friendsPayload)
            ? friendsPayload
            : [];

      const groupsPayload = groupsRes && groupsRes.ok ? await groupsRes.json().catch(() => ({})) : {};
      const rawGroups: any[] = Array.isArray(groupsPayload?.data?.groups)
        ? groupsPayload.data.groups
        : Array.isArray(groupsPayload?.data)
          ? groupsPayload.data
          : Array.isArray(groupsPayload)
            ? groupsPayload
            : [];

      const currentUserEmail = getCurrentUserEmail();
      const friendMap = new Map<string, FriendItem>();

      rawFriends.forEach((f) => {
        const email = String(f.email || "").trim().toLowerCase();
        if (!email) return;
        friendMap.set(email, {
          id: f.id ? String(f.id) : undefined,
          email,
          name: String(f.name || f.fullName || email.split("@")[0]),
          upiId: String(f.upiId || `${email.split("@")[0]}@upi`),
          totalOwedToMe: Math.round((Number(f.totalOwedToMe) || 0) * 100) / 100,
          totalOwedByMe: Math.round((Number(f.totalOwedByMe) || 0) * 100) / 100,
          sharedGroups: Array.isArray(f.sharedGroups) ? f.sharedGroups.map(String) : [],
          groupBreakdowns: Array.isArray(f.groupBreakdowns)
            ? f.groupBreakdowns.map((gb: any) => ({
                groupId: gb.groupId ? String(gb.groupId) : undefined,
                groupName: String(gb.groupName || "Shared Group"),
                owesYou: Math.round((Number(gb.owesYou) || 0) * 100) / 100,
                youOwe: Math.round((Number(gb.youOwe) || 0) * 100) / 100,
              }))
            : [],
        });
      });

      const computedTransfers: FriendToFriendTransfer[] = [];
      const summariesMap: Record<string, GroupSummarySnapshot> = {};

      rawGroups.forEach((grp, gIdx) => {
        const gId = String(grp.id ?? grp._id ?? `grp_${gIdx}`);
        const gName = String(grp.name ?? "Shared Group");
        const members: any[] = Array.isArray(grp.members) ? grp.members : [];
        if (members.length === 0) return;

        const normalizedMembers: GroupMemberSummary[] = members.map((m, idx) => {
          const u = m.user && typeof m.user === "object" ? m.user : {};
          const mEmail = String(m.email ?? u.email ?? "").trim().toLowerCase();
          const isMe = m.isCurrentUser === true || (Boolean(currentUserEmail) && mEmail === currentUserEmail);
          return {
            id: String(m.userId ?? m.id ?? `m_${idx}`),
            name: isMe ? "You" : String(m.name ?? u.name ?? mEmail.split("@")[0] ?? "Member"),
            email: mEmail,
            isMe,
            netBalance: Math.round((Number(m.netBalance ?? m.balance ?? 0) || 0) * 100) / 100,
          };
        });

        // Compute simplified transfers for this group in integer minor units so
        // pair obligations match the backend without floating-point drift.
        const debtors = normalizedMembers
          .map((m) => ({ ...m, remMinor: Math.round(-m.netBalance * 100) }))
          .filter((m) => m.remMinor > 0)
          .sort((a, b) => b.remMinor - a.remMinor);

        const creditors = normalizedMembers
          .map((m) => ({ ...m, remMinor: Math.round(m.netBalance * 100) }))
          .filter((m) => m.remMinor > 0)
          .sort((a, b) => b.remMinor - a.remMinor);

        const groupPairTransfers: FriendToFriendTransfer[] = [];
        let i = 0;
        let j = 0;
        while (i < debtors.length && j < creditors.length) {
          const payMinor = Math.min(debtors[i].remMinor, creditors[j].remMinor);
          if (payMinor > 0) {
            const transfer: FriendToFriendTransfer = {
              id: `${gId}_${debtors[i].id}_${creditors[j].id}`,
              fromMemberId: debtors[i].id,
              toMemberId: creditors[j].id,
              fromName: debtors[i].name,
              toName: creditors[j].name,
              amount: payMinor / 100,
              groupName: gName,
              groupId: gId,
              involvesCurrentUser: debtors[i].isMe || creditors[j].isMe,
            };
            computedTransfers.push(transfer);
            groupPairTransfers.push(transfer);
          }
          debtors[i].remMinor -= payMinor;
          creditors[j].remMinor -= payMinor;
          if (debtors[i].remMinor <= 0) i++;
          if (creditors[j].remMinor <= 0) j++;
        }

        const myMemberId = normalizedMembers.find((m) => m.isMe)?.id;

        // Attach shared group info & breakdowns to friends
        normalizedMembers.forEach((m) => {
          if (m.isMe || !m.email) return;
          const owesYouInGroup = myMemberId
            ? groupPairTransfers
                .filter((t) => t.fromMemberId === m.id && t.toMemberId === myMemberId)
                .reduce((s, t) => s + t.amount, 0)
            : 0;
          const youOweInGroup = myMemberId
            ? groupPairTransfers
                .filter((t) => t.fromMemberId === myMemberId && t.toMemberId === m.id)
                .reduce((s, t) => s + t.amount, 0)
            : 0;

          const breakdown: FriendGroupBreakdown = {
            groupId: gId,
            groupName: gName,
            owesYou: Math.round(owesYouInGroup * 100) / 100,
            youOwe: Math.round(youOweInGroup * 100) / 100,
          };

          const existing = friendMap.get(m.email);
          if (existing) {
            if (!existing.sharedGroups.includes(gName)) existing.sharedGroups.push(gName);
            const existingIdx = existing.groupBreakdowns.findIndex((b) =>
              b.groupId ? b.groupId === gId : b.groupName === gName
            );
            if (existingIdx >= 0) {
              existing.groupBreakdowns[existingIdx] = breakdown;
            } else {
              existing.groupBreakdowns.push(breakdown);
            }
          } else {
            friendMap.set(m.email, {
              id: m.id,
              email: m.email,
              name: m.name,
              upiId: `${m.email.split("@")[0]}@upi`,
              totalOwedToMe: breakdown.owesYou,
              totalOwedByMe: breakdown.youOwe,
              sharedGroups: [gName],
              groupBreakdowns: [breakdown],
            });
          }
        });

        const rawExpenses: any[] = Array.isArray(grp.expenses) ? grp.expenses : [];
        const totalSpend =
          Number(grp.totalSpend ?? grp.totalAmount) ||
          rawExpenses.reduce((sum, e) => sum + (Number(e.totalAmount ?? e.amount) || 0), 0);

        summariesMap[gId] = {
          groupId: gId,
          groupName: gName,
          totalSpend: Math.round(totalSpend * 100) / 100,
          members: normalizedMembers,
        };
      });

      const list = Array.from(friendMap.values()).map((friend) => {
        if (friend.groupBreakdowns.length === 0) return friend;
        const totalOwedToMe =
          Math.round(friend.groupBreakdowns.reduce((sum, gb) => sum + gb.owesYou, 0) * 100) / 100;
        const totalOwedByMe =
          Math.round(friend.groupBreakdowns.reduce((sum, gb) => sum + gb.youOwe, 0) * 100) / 100;
        return {
          ...friend,
          totalOwedToMe,
          totalOwedByMe,
        };
      });
      setFriends(list);
      setGroupTransfers(computedTransfers);
      setGroupSummaries(summariesMap);
      setQuickSplit((prev) => ({
        ...prev,
        friendEmail: prev.friendEmail || (list[0]?.email ?? ""),
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load friends and balances.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  // Initial fetch (runs strictly once on mount) + auto-refresh listeners
  useEffect(() => {
    void fetchAllData(false);

    const handleRefresh = () => void fetchAllData(true);
    window.addEventListener("splitmate:notifications-refresh", handleRefresh);
    window.addEventListener("splitmate:expenses-updated", handleRefresh);
    window.addEventListener("focus", handleRefresh);

    return () => {
      window.removeEventListener("splitmate:notifications-refresh", handleRefresh);
      window.removeEventListener("splitmate:expenses-updated", handleRefresh);
      window.removeEventListener("focus", handleRefresh);
    };
  }, [fetchAllData]);

  const summary = useMemo(() => {
    let toReceive = 0;
    let toGive = 0;
    friends.forEach((f) => {
      toReceive += f.totalOwedToMe;
      toGive += f.totalOwedByMe;
    });
    return {
      toReceive: Math.round(toReceive * 100) / 100,
      toGive: Math.round(toGive * 100) / 100,
      netBalance: Math.round((toReceive - toGive) * 100) / 100,
    };
  }, [friends]);

  const filteredFriends = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return friends;
    return friends.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        f.email.toLowerCase().includes(q) ||
        f.upiId.toLowerCase().includes(q) ||
        f.sharedGroups.some((g) => g.toLowerCase().includes(q))
    );
  }, [friends, searchQuery]);

  const filteredTransfers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return groupTransfers;
    return groupTransfers.filter(
      (t) =>
        t.fromName.toLowerCase().includes(q) ||
        t.toName.toLowerCase().includes(q) ||
        t.groupName.toLowerCase().includes(q)
    );
  }, [groupTransfers, searchQuery]);

  const groupedTransfers = useMemo(() => {
    const groups = new Map<
      string,
      {
        groupKey: string;
        groupId?: string;
        groupName: string;
        involvesCurrentUser: boolean;
        totalPending: number;
        transfers: FriendToFriendTransfer[];
      }
    >();

    filteredTransfers.forEach((tr) => {
      const key = tr.groupId || tr.groupName;
      const existing = groups.get(key);
      if (existing) {
        existing.transfers.push(tr);
        existing.totalPending = Math.round((existing.totalPending + tr.amount) * 100) / 100;
        if (tr.involvesCurrentUser) existing.involvesCurrentUser = true;
      } else {
        groups.set(key, {
          groupKey: key,
          groupId: tr.groupId,
          groupName: tr.groupName,
          involvesCurrentUser: tr.involvesCurrentUser,
          totalPending: Math.round(tr.amount * 100) / 100,
          transfers: [tr],
        });
      }
    });

    return Array.from(groups.values());
  }, [filteredTransfers]);

  async function handleAddFriend(e: React.FormEvent) {
    e.preventDefault();
    const clean = inviteEmail.trim().toLowerCase();
    if (!clean || addingFriend) return;
    if (friends.some((f) => f.email === clean)) {
      setInviteEmail("");
      return;
    }

    setAddingFriend(true);
    setInviteEmail("");

    // Optimistic insert
    setFriends((prev) => [
      {
        name: clean.split("@")[0],
        email: clean,
        upiId: `${clean.split("@")[0]}@upi`,
        totalOwedToMe: 0,
        totalOwedByMe: 0,
        sharedGroups: [],
        groupBreakdowns: [],
      },
      ...prev,
    ]);

    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/friends/requests`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({ email: clean }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || "Could not add friend.");
      }
      // Re-sync real server state silently
      await fetchAllData(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send friend request.");
      await fetchAllData(true);
    } finally {
      setAddingFriend(false);
    }
  }

  async function handleQuickSplitSubmit(e: React.FormEvent) {
    e.preventDefault();
    const numeric = parseFloat(quickSplit.amount);
    if (!quickSplit.friendEmail || !quickSplit.title.trim() || !Number.isFinite(numeric) || numeric <= 0) return;

    const half = Math.round((numeric / 2) * 100) / 100;
    setQuickSplit((p) => ({ ...p, saving: true }));

    // Optimistic update
    setFriends((prev) =>
      prev.map((f) =>
        f.email !== quickSplit.friendEmail
          ? f
          : {
              ...f,
              totalOwedToMe: quickSplit.paidBy === "ME" ? Math.round((f.totalOwedToMe + half) * 100) / 100 : f.totalOwedToMe,
              totalOwedByMe: quickSplit.paidBy === "FRIEND" ? Math.round((f.totalOwedByMe + half) * 100) / 100 : f.totalOwedByMe,
            }
      )
    );

    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/expenses`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          title: quickSplit.title.trim(),
          totalAmount: numeric,
          friendEmail: quickSplit.friendEmail,
          paidBy: quickSplit.paidBy,
          splitType: "EQUAL",
        }),
      });
      if (!res.ok) throw new Error("Failed to save split.");

      setQuickSplit((p) => ({ ...p, open: false, title: "", amount: "", saving: false }));
      window.dispatchEvent(new Event("splitmate:notifications-refresh"));
      await fetchAllData(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save 1-on-1 split.");
      setQuickSplit((p) => ({ ...p, saving: false }));
      await fetchAllData(true);
    }
  }

  const summaryCards = [
    {
      label: "To Receive",
      value: formatINR(summary.toReceive),
      sub: "Friends owe you",
      icon: ArrowDownLeft,
      cardStyle: "border-emerald-200/80 bg-emerald-50/20 dark:border-emerald-800/60 dark:bg-emerald-950/10",
      iconStyle: "bg-emerald-100/80 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400",
      valStyle: "text-emerald-600 dark:text-emerald-400",
      labelStyle: "text-emerald-600 dark:text-emerald-400",
    },
    {
      label: "To Give",
      value: formatINR(summary.toGive),
      sub: "You owe friends",
      icon: ArrowUpRight,
      cardStyle: "border-rose-200/80 bg-rose-50/20 dark:border-rose-800/60 dark:bg-rose-950/10",
      iconStyle: "bg-rose-100/80 text-rose-600 dark:bg-rose-950 dark:text-rose-400",
      valStyle: "text-rose-600 dark:text-rose-400",
      labelStyle: "text-rose-600 dark:text-rose-400",
    },
    {
      label: "Net Position",
      value:
        summary.netBalance > 0
          ? `+${formatINR(summary.netBalance)}`
          : summary.netBalance < 0
            ? `-${formatINR(Math.abs(summary.netBalance))}`
            : "Settled (₹0.00)",
      sub: `Across ${friends.length} ${friends.length === 1 ? "friend" : "friends"}`,
      icon: Scale,
      cardStyle: "col-span-2 lg:col-span-1 border-indigo-200/80 bg-indigo-50/20 dark:border-indigo-800/60 dark:bg-indigo-950/10",
      iconStyle: "bg-indigo-100/80 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400",
      valStyle:
        summary.netBalance > 0
          ? "text-emerald-600 dark:text-emerald-400"
          : summary.netBalance < 0
            ? "text-rose-600 dark:text-rose-400"
            : "text-slate-900 dark:text-white",
      labelStyle: "text-indigo-600 dark:text-indigo-400",
    },
  ];

  return (
    <AppLayout
      title="Friends & Balances"
      subtitle="Track 1-on-1 balances and simplified group settlements"
      headerActions={
        <button
          type="button"
          onClick={() => setQuickSplit((p) => ({ ...p, open: !p.open }))}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700 cursor-pointer"
        >
          {quickSplit.open ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          <span>{quickSplit.open ? "Close" : "Split 1-on-1"}</span>
        </button>
      }
    >
      <div className="space-y-4 sm:space-y-5 pb-20 sm:pb-6">
        {error && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => void fetchAllData(false)}
              className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* INLINE 1-ON-1 SPLIT DRAWER */}
        {quickSplit.open && (
          <form
            onSubmit={handleQuickSplitSubmit}
            className="space-y-3 rounded-2xl border border-indigo-300 bg-white p-4 shadow-md sm:p-5 dark:border-indigo-700 dark:bg-zinc-900"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Receipt className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <h2 className="font-display text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                  Quick 1-on-1 Split (50/50)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setQuickSplit((p) => ({ ...p, open: false }))}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:text-zinc-400 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-200">Friend</label>
                <select
                  required
                  value={quickSplit.friendEmail}
                  onChange={(e) => setQuickSplit((p) => ({ ...p, friendEmail: e.target.value }))}
                  className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 text-xs font-bold text-slate-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-white"
                >
                  {friends.length === 0 ? (
                    <option value="">Add a friend first</option>
                  ) : (
                    friends.map((f) => (
                      <option key={f.email} value={f.email}>
                        {f.name}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-200">Description</label>
                <input
                  required
                  placeholder="e.g. Lunch, Cab"
                  value={quickSplit.title}
                  onChange={(e) => setQuickSplit((p) => ({ ...p, title: e.target.value }))}
                  className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-medium text-slate-900 outline-none focus:border-indigo-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-200">Amount (₹)</label>
                <input
                  required
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="400.00"
                  value={quickSplit.amount}
                  onChange={(e) => setQuickSplit((p) => ({ ...p, amount: e.target.value }))}
                  className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-900 tabular-nums outline-none focus:border-indigo-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-zinc-200">Paid By</label>
                <select
                  value={quickSplit.paidBy}
                  onChange={(e) => setQuickSplit((p) => ({ ...p, paidBy: e.target.value as "ME" | "FRIEND" }))}
                  className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 text-xs font-bold text-slate-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-white"
                >
                  <option value="ME">You paid</option>
                  <option value="FRIEND">Friend paid</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={quickSplit.saving || friends.length === 0}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                {quickSplit.saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                <span>{quickSplit.saving ? "Saving..." : "Save 50/50 Split"}</span>
              </button>
            </div>
          </form>
        )}

        {/* SUMMARY STRIP */}
        <section className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-3">
          {summaryCards.map((c) => {
            const Icon = c.icon;
            return (
              <div
                key={c.label}
                className={`rounded-2xl border bg-white p-3.5 shadow-2xs sm:p-5 dark:bg-zinc-900 ${c.cardStyle}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`truncate text-xs font-bold uppercase tracking-wider ${c.labelStyle}`}>
                    {c.label}
                  </span>
                  <span className={`hidden h-8 w-8 items-center justify-center rounded-xl sm:flex ${c.iconStyle}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                </div>
                <p className={`mt-1.5 truncate font-display text-lg font-extrabold tabular-nums sm:text-2xl ${c.valStyle}`}>
                  {c.value}
                </p>
                <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-zinc-400">{c.sub}</p>
              </div>
            );
          })}
        </section>

        {/* ADD FRIEND & SEARCH ROW */}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          <form
            onSubmit={handleAddFriend}
            className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xs sm:p-3.5 lg:col-span-7 dark:border-zinc-800 dark:bg-zinc-900"
          >
            <div className="relative flex-1">
              <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="email"
                required
                placeholder="Add friend by email address..."
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pr-3 pl-9 text-xs font-medium text-slate-900 outline-none focus:border-indigo-500 focus:bg-white sm:text-sm dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:bg-zinc-900"
              />
            </div>
            <button
              type="submit"
              disabled={addingFriend}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
            >
              {addingFriend ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
              <span>Add</span>
            </button>
          </form>

          <div className="flex items-center rounded-2xl border border-slate-200 bg-white p-3 shadow-2xs sm:p-3.5 lg:col-span-5 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="relative w-full">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search friend, group, or UPI..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pr-3 pl-9 text-xs font-medium text-slate-900 outline-none focus:border-indigo-500 focus:bg-white sm:text-sm dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:focus:bg-zinc-900"
              />
            </div>
          </div>
        </div>

        {/* VIEW TOGGLE TABS */}
        <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-slate-100 p-1 sm:inline-flex dark:border-zinc-800 dark:bg-zinc-900">
          {(
            [
              ["FRIENDS", Users, `Friends (${filteredFriends.length})`],
              ["TRANSFERS", Handshake, `Who Owes Whom (${groupedTransfers.length})`],
            ] as const
          ).map(([tabId, Icon, label]) => (
            <button
              key={tabId}
              type="button"
              onClick={() => setActiveTab(tabId)}
              className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-4 text-xs font-bold transition cursor-pointer ${
                activeTab === tabId
                  ? "bg-white text-indigo-600 shadow-xs dark:bg-zinc-800 dark:text-white"
                  : "text-slate-600 hover:text-slate-900 dark:text-zinc-300"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* CONTENT AREA */}
        {loading ? (
          <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white p-12 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-700 dark:text-zinc-200">
              <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
              <span>Loading friends and balances...</span>
            </div>
          </div>
        ) : activeTab === "TRANSFERS" ? (
          <div className="space-y-3">
            {groupedTransfers.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-zinc-700 dark:bg-zinc-900">
                <Handshake className="mx-auto h-8 w-8 text-emerald-500" />
                <p className="mt-2 text-sm font-bold text-slate-900 dark:text-white">No pending group transfers</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                  Everyone across your shared groups is settled up!
                </p>
              </div>
            ) : (
              groupedTransfers.map((grp) => {
                const isOpen = expandedId === grp.groupKey;
                const snapshot = grp.groupId ? groupSummaries[grp.groupId] : undefined;

                return (
                  <div
                    key={grp.groupKey}
                    className={`overflow-hidden rounded-2xl border transition ${
                      grp.involvesCurrentUser
                        ? "border-indigo-300 bg-indigo-50/30 dark:border-indigo-700/70 dark:bg-indigo-950/20"
                        : "border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? null : grp.groupKey)}
                      className="flex w-full items-center justify-between gap-3 p-4 text-left cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                            <FolderKanban className="h-4 w-4 text-indigo-500" />
                            {grp.groupName}
                          </span>
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-zinc-800 dark:text-zinc-300">
                            {grp.transfers.length} {grp.transfers.length === 1 ? "transfer" : "transfers"}
                          </span>
                          <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                            {isOpen ? "Hide breakdown" : "Group breakdown"}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-display text-sm font-black tabular-nums text-indigo-600 sm:text-base dark:text-indigo-400">
                          {formatINR(grp.totalPending)}
                        </span>
                        <ChevronDown
                          className={`h-4 w-4 text-slate-400 transition-transform ${
                            isOpen ? "rotate-180 text-indigo-600" : ""
                          }`}
                        />
                      </div>
                    </button>

                    <div className="divide-y divide-slate-100 border-t border-slate-200/70 bg-white/80 px-4 dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900/60">
                      {grp.transfers.map((tr) => (
                        <div key={tr.id} className="flex items-center justify-between gap-3 py-2.5">
                          <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-slate-900 sm:text-sm dark:text-white">
                            <span>{tr.fromName}</span>
                            <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                            <span>{tr.toName}</span>
                          </div>
                          <span className="shrink-0 font-display text-xs font-black tabular-nums text-indigo-600 sm:text-sm dark:text-indigo-400">
                            {formatINR(tr.amount)}
                          </span>
                        </div>
                      ))}
                    </div>

                    {isOpen && snapshot && (
                      <div className="space-y-2.5 border-t border-slate-200 bg-slate-50/80 p-4 dark:border-zinc-800 dark:bg-zinc-950">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold uppercase tracking-wider text-slate-500">
                            {snapshot.groupName} Members
                          </span>
                          <span className="font-bold text-slate-900 tabular-nums dark:text-white">
                            Total Spend: {formatINR(snapshot.totalSpend)}
                          </span>
                        </div>

                        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white px-3 py-1 dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
                          {snapshot.members.map((m) => (
                            <div key={m.id} className="flex items-center justify-between py-2 text-xs">
                              <span className="font-semibold text-slate-800 dark:text-zinc-200">{m.name}</span>
                              <span
                                className={`font-extrabold tabular-nums ${
                                  m.netBalance > 0.009
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : m.netBalance < -0.009
                                      ? "text-rose-600 dark:text-rose-400"
                                      : "text-slate-500"
                                }`}
                              >
                                {m.netBalance > 0.009
                                  ? `Gets +${formatINR(m.netBalance)}`
                                  : m.netBalance < -0.009
                                    ? `Gives ${formatINR(Math.abs(m.netBalance))}`
                                    : "Settled"}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        ) : filteredFriends.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-zinc-700 dark:bg-zinc-900">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400">
              <Users className="h-6 w-6" />
            </div>
            <h2 className="mt-3 font-display text-base font-bold text-slate-900 dark:text-white">
              {searchQuery.trim() ? "No matching friends found" : "No friends added yet"}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
              {searchQuery.trim()
                ? "Try a different name, email, or group."
                : "Add a friend using their email address above to track balances."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
            {filteredFriends.map((friend) => {
              const net = Math.round((friend.totalOwedToMe - friend.totalOwedByMe) * 100) / 100;
              const isOpen = expandedId === friend.email;

              return (
                <div
                  key={friend.email}
                  className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs transition hover:border-indigo-300 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-indigo-700"
                >
                  <div
                    className={`h-1.5 w-full ${
                      net > 0.009
                        ? "bg-emerald-500"
                        : net < -0.009
                          ? "bg-rose-500"
                          : "bg-slate-200 dark:bg-zinc-800"
                    }`}
                  />

                  <div className="p-4 sm:p-5">
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-100 font-display text-sm font-extrabold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                          {friend.name.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <h2 className="truncate font-display text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                            {friend.name}
                          </h2>
                          <p className="truncate text-xs text-slate-500 dark:text-zinc-400">{friend.email}</p>
                        </div>
                      </div>

                      <span
                        className={`shrink-0 rounded-lg px-2.5 py-1 font-display text-xs font-extrabold tabular-nums ${
                          net > 0.009
                            ? "bg-emerald-100/80 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
                            : net < -0.009
                              ? "bg-rose-100/80 text-rose-800 dark:bg-rose-950 dark:text-rose-200"
                              : "bg-slate-100 text-slate-600 dark:bg-zinc-800 dark:text-zinc-300"
                        }`}
                      >
                        {net > 0.009
                          ? `Owes you ${formatINR(net)}`
                          : net < -0.009
                            ? `You owe ${formatINR(Math.abs(net))}`
                            : "Settled"}
                      </span>
                    </div>

                    <div className="mt-3.5 grid grid-cols-2 gap-2 rounded-xl border border-slate-100 bg-slate-50/80 p-2.5 dark:border-zinc-800 dark:bg-zinc-950">
                      <div>
                        <p className="text-[11px] font-semibold text-slate-500">To Receive</p>
                        <p className="mt-0.5 text-xs font-extrabold tabular-nums text-emerald-600 sm:text-sm dark:text-emerald-400">
                          {formatINR(friend.totalOwedToMe)}
                        </p>
                      </div>
                      <div className="border-l border-slate-200/80 pl-2.5 dark:border-zinc-800">
                        <p className="text-[11px] font-semibold text-slate-500">To Give</p>
                        <p className="mt-0.5 text-xs font-extrabold tabular-nums text-rose-600 sm:text-sm dark:text-rose-400">
                          {formatINR(friend.totalOwedByMe)}
                        </p>
                      </div>
                    </div>

                    {isOpen && (
                      <div className="mt-3 rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3 text-xs dark:border-indigo-800/60 dark:bg-indigo-950/30">
                        <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                          Group-by-Group Breakdown
                        </p>
                        {friend.groupBreakdowns.length === 0 ? (
                          <p className="text-slate-600 dark:text-zinc-300">
                            Connected via direct 1-on-1 splits (no shared groups yet).
                          </p>
                        ) : (
                          <div className="divide-y divide-indigo-200/50 dark:divide-indigo-800/50">
                            {friend.groupBreakdowns.map((gb, idx) => (
                              <div key={`${gb.groupName}-${idx}`} className="flex items-center justify-between py-1.5">
                                <span className="font-semibold text-slate-800 dark:text-zinc-200">{gb.groupName}</span>
                                <span className="font-bold tabular-nums text-slate-700 dark:text-zinc-300">
                                  {gb.owesYou > 0
                                    ? `Owes you ${formatINR(gb.owesYou)}`
                                    : gb.youOwe > 0
                                      ? `You owe ${formatINR(gb.youOwe)}`
                                      : "Settled in group"}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs dark:border-zinc-800">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {friend.sharedGroups.length > 0 ? (
                          friend.sharedGroups.map((g) => (
                            <span
                              key={g}
                              className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700 dark:bg-zinc-800 dark:text-zinc-200"
                            >
                              <FolderKanban className="h-3 w-3 text-indigo-500" />
                              {g}
                            </span>
                          ))
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2 py-1 text-xs font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                            <Users className="h-3 w-3" />
                            1-on-1
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={() => setExpandedId(isOpen ? null : friend.email)}
                          className="inline-flex h-7 items-center gap-1 rounded-lg bg-slate-100 px-2.5 text-xs font-bold text-slate-700 hover:bg-slate-200 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                        >
                          <span>{isOpen ? "Hide" : "Summary"}</span>
                          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(friend.upiId);
                          setCopiedEmail(friend.email);
                          setTimeout(() => setCopiedEmail(null), 2000);
                        }}
                        className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-bold text-indigo-600 transition hover:bg-indigo-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-indigo-300 cursor-pointer"
                      >
                        {copiedEmail === friend.email ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-500" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Smartphone className="h-3.5 w-3.5 text-slate-400" />
                            <span className="max-w-[110px] truncate">{friend.upiId}</span>
                            <Copy className="h-3 w-3 opacity-80" />
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppLayout>
  );
}