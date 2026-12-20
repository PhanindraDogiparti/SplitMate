const { getClient } = require('../config/database');
const { toAmount } = require('../utils/helpers');

/**
 * Computes per-friend balances and group breakdowns for a user using
 * simplified pair transfers within each shared group.
 */
async function getFriendsForUser(userEmail) {
  const db = getClient();
  const normalizedUserEmail = String(userEmail || '').trim().toLowerCase();

  if (!normalizedUserEmail) {
    return {
      friends: [],
      summary: {
        totalOwedToMe: 0,
        totalOwedByMe: 0,
        netPosition: 0,
      },
    };
  }

  const [groupsResult, membersResult] = await Promise.all([
    db.execute({
      sql: `SELECT g.id, g.name, g.currency
        FROM groups g
        JOIN group_members gm ON gm.group_id = g.id
        WHERE lower(gm.email) = lower(?)
        ORDER BY g.name`,
      args: [normalizedUserEmail],
    }),
    db.execute({
      sql: `SELECT m.id, m.group_id, m.name, m.email, m.upi_id, m.role, m.net_balance_minor
        FROM group_members m
        WHERE EXISTS (
          SELECT 1 FROM group_members mine
          WHERE mine.group_id = m.group_id AND lower(mine.email) = lower(?)
        )
        ORDER BY m.group_id, m.created_at, m.name`,
      args: [normalizedUserEmail],
    }),
  ]);

  if (groupsResult.rows.length === 0) {
    return {
      friends: [],
      summary: {
        totalOwedToMe: 0,
        totalOwedByMe: 0,
        netPosition: 0,
      },
    };
  }

  const membersByGroup = new Map();
  for (const member of membersResult.rows) {
    const list = membersByGroup.get(member.group_id) || [];
    list.push(member);
    membersByGroup.set(member.group_id, list);
  }

  const friendBalances = {};

  for (const group of groupsResult.rows) {
    const rawMembers = membersByGroup.get(group.id) || [];
    const normalizedMembers = rawMembers.map((member) => {
      const email = member.email ? String(member.email).trim().toLowerCase() : '';
      return {
        id: member.id,
        name: member.name,
        email,
        upiId: member.upi_id || '',
        isMe: Boolean(email && email === normalizedUserEmail),
        netBalanceMinor: Number(member.net_balance_minor) || 0,
      };
    });

    // In group_members, net_balance_minor > 0 means the member IS OWED money (creditor)
    // and net_balance_minor < 0 means the member OWES money (debtor).
    const debtors = normalizedMembers
      .filter((m) => m.netBalanceMinor < 0)
      .map((m) => ({ ...m, rem: -m.netBalanceMinor }))
      .sort((a, b) => b.rem - a.rem);

    const creditors = normalizedMembers
      .filter((m) => m.netBalanceMinor > 0)
      .map((m) => ({ ...m, rem: m.netBalanceMinor }))
      .sort((a, b) => b.rem - a.rem);

    const owesYouByEmailMinor = new Map();
    const youOweByEmailMinor = new Map();

    let i = 0;
    let j = 0;
    while (i < debtors.length && j < creditors.length) {
      const payMinor = Math.min(debtors[i].rem, creditors[j].rem);
      if (payMinor > 0) {
        if (creditors[j].isMe && debtors[i].email) {
          owesYouByEmailMinor.set(
            debtors[i].email,
            (owesYouByEmailMinor.get(debtors[i].email) || 0) + payMinor,
          );
        } else if (debtors[i].isMe && creditors[j].email) {
          youOweByEmailMinor.set(
            creditors[j].email,
            (youOweByEmailMinor.get(creditors[j].email) || 0) + payMinor,
          );
        }
      }
      debtors[i].rem -= payMinor;
      creditors[j].rem -= payMinor;
      if (debtors[i].rem <= 0) i++;
      if (creditors[j].rem <= 0) j++;
    }

    for (const member of normalizedMembers) {
      if (member.isMe || !member.email) continue;

      if (!friendBalances[member.email]) {
        friendBalances[member.email] = {
          name: member.name,
          email: member.email,
          upiId: member.upiId,
          totalOwedToMeMinor: 0,
          totalOwedByMeMinor: 0,
          sharedGroups: [],
          groupBreakdowns: [],
        };
      }

      const friend = friendBalances[member.email];
      if (!friend.upiId && member.upiId) {
        friend.upiId = member.upiId;
      }
      if (!friend.sharedGroups.includes(group.name)) {
        friend.sharedGroups.push(group.name);
      }

      const owesYouMinor = owesYouByEmailMinor.get(member.email) || 0;
      const youOweMinor = youOweByEmailMinor.get(member.email) || 0;

      friend.totalOwedToMeMinor += owesYouMinor;
      friend.totalOwedByMeMinor += youOweMinor;
      friend.groupBreakdowns.push({
        groupId: group.id,
        groupName: group.name,
        owesYou: toAmount(owesYouMinor),
        youOwe: toAmount(youOweMinor),
      });
    }
  }

  const friendsList = Object.values(friendBalances)
    .map((data) => ({
      name: data.name,
      email: data.email,
      upiId: data.upiId,
      totalOwedToMe: toAmount(data.totalOwedToMeMinor),
      totalOwedByMe: toAmount(data.totalOwedByMeMinor),
      sharedGroups: data.sharedGroups,
      groupBreakdowns: data.groupBreakdowns,
    }))
    .sort((a, b) => b.totalOwedToMe - a.totalOwedToMe);

  const totalOwedToMeMinor = Object.values(friendBalances).reduce(
    (sum, f) => sum + f.totalOwedToMeMinor,
    0,
  );
  const totalOwedByMeMinor = Object.values(friendBalances).reduce(
    (sum, f) => sum + f.totalOwedByMeMinor,
    0,
  );

  return {
    friends: friendsList,
    summary: {
      totalOwedToMe: toAmount(totalOwedToMeMinor),
      totalOwedByMe: toAmount(totalOwedByMeMinor),
      netPosition: toAmount(totalOwedToMeMinor - totalOwedByMeMinor),
    },
  };
}

module.exports = {
  getFriendsForUser,
};
