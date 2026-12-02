const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const databasePath = path.join(os.tmpdir(), `splitmate-friends-${crypto.randomUUID()}.db`);
process.env.TURSO_DATABASE_URL = `file:${databasePath}`;
process.env.TURSO_AUTH_TOKEN = '';
process.env.NODE_ENV = 'development';

const { initializeDatabase, closeDatabase } = require('../src/config/database');
const groupService = require('../src/services/group.service');
const { getFriendsForUser } = require('../src/services/friends.service');

test('computes To Receive, To Give, and settled balances accurately across expenses and settlements', async (t) => {
  await initializeDatabase();

  t.after(async () => {
    await closeDatabase();
    for (const suffix of ['', '-shm', '-wal']) {
      fs.rmSync(`${databasePath}${suffix}`, { force: true });
    }
  });

  // 1. Create a 2-person group: Me + Alice
  const group1 = await groupService.createGroup({
    name: 'Roommates',
    members: [
      { name: 'Me', email: 'me@example.com', role: 'ADMIN' },
      { name: 'Alice', email: 'alice@example.com', role: 'MEMBER' },
    ],
  });
  const me1 = group1.members.find((m) => m.email === 'me@example.com');
  const alice1 = group1.members.find((m) => m.email === 'alice@example.com');

  // Me pays 400 split 50/50 -> Alice owes Me 200 (To Receive = 200, To Give = 0)
  await groupService.createExpense(group1.id, {
    title: 'Groceries',
    amount: 400,
    paidByMemberId: me1.id,
  });

  let result = await getFriendsForUser('me@example.com');
  assert.equal(result.summary.totalOwedToMe, 200);
  assert.equal(result.summary.totalOwedByMe, 0);
  assert.equal(result.summary.netPosition, 200);

  let aliceFriend = result.friends.find((f) => f.email === 'alice@example.com');
  assert.equal(aliceFriend.totalOwedToMe, 200);
  assert.equal(aliceFriend.totalOwedByMe, 0);
  assert.deepEqual(aliceFriend.groupBreakdowns, [
    { groupId: group1.id, groupName: 'Roommates', owesYou: 200, youOwe: 0 },
  ]);

  // Partial settlement from Alice -> Me of 50 -> To Receive = 150, To Give = 0
  await groupService.createSettlement(group1.id, {
    fromMemberId: alice1.id,
    toMemberId: me1.id,
    amount: 50,
    paymentMethod: 'UPI',
  });

  result = await getFriendsForUser('me@example.com');
  assert.equal(result.summary.totalOwedToMe, 150);
  assert.equal(result.summary.totalOwedByMe, 0);
  assert.equal(result.summary.netPosition, 150);

  // Remaining settlement of 150 -> both sides become 0
  await groupService.createSettlement(group1.id, {
    fromMemberId: alice1.id,
    toMemberId: me1.id,
    amount: 150,
    paymentMethod: 'UPI',
  });

  result = await getFriendsForUser('me@example.com');
  assert.equal(result.summary.totalOwedToMe, 0);
  assert.equal(result.summary.totalOwedByMe, 0);
  assert.equal(result.summary.netPosition, 0);
  aliceFriend = result.friends.find((f) => f.email === 'alice@example.com');
  assert.equal(aliceFriend.totalOwedToMe, 0);
  assert.equal(aliceFriend.totalOwedByMe, 0);

  // 2. Multi-member group: Me + Alice + Bob
  // Alice pays 300 split equally (100 each) -> Me owes Alice 100, Bob owes Alice 100.
  // For Me: To Receive = 0, To Give = 100 (Alice = 100, Bob = 0).
  const group2 = await groupService.createGroup({
    name: 'Trip',
    members: [
      { name: 'Me', email: 'me@example.com', role: 'ADMIN' },
      { name: 'Alice', email: 'alice@example.com', role: 'MEMBER' },
      { name: 'Bob', email: 'bob@example.com', role: 'MEMBER' },
    ],
  });
  const me2 = group2.members.find((m) => m.email === 'me@example.com');
  const alice2 = group2.members.find((m) => m.email === 'alice@example.com');

  await groupService.createExpense(group2.id, {
    title: 'Cab',
    amount: 300,
    paidByMemberId: alice2.id,
  });

  result = await getFriendsForUser('me@example.com');
  assert.equal(result.summary.totalOwedToMe, 0);
  assert.equal(result.summary.totalOwedByMe, 100);
  assert.equal(result.summary.netPosition, -100);

  aliceFriend = result.friends.find((f) => f.email === 'alice@example.com');
  const bobFriend = result.friends.find((f) => f.email === 'bob@example.com');
  assert.equal(aliceFriend.totalOwedToMe, 0);
  assert.equal(aliceFriend.totalOwedByMe, 100);
  assert.equal(bobFriend.totalOwedToMe, 0);
  assert.equal(bobFriend.totalOwedByMe, 0);

  // Me settles 100 with Alice -> both sides return to 0
  await groupService.createSettlement(group2.id, {
    fromMemberId: me2.id,
    toMemberId: alice2.id,
    amount: 100,
    paymentMethod: 'UPI',
  });

  result = await getFriendsForUser('me@example.com');
  assert.equal(result.summary.totalOwedToMe, 0);
  assert.equal(result.summary.totalOwedByMe, 0);
  assert.equal(result.summary.netPosition, 0);
});
