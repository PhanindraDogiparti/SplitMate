const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { test } = require('node:test');

const databasePath = path.join(os.tmpdir(), `splitmate-profile-${crypto.randomUUID()}.db`);
process.env.TURSO_DATABASE_URL = `file:${databasePath}`;
process.env.TURSO_AUTH_TOKEN = '';
process.env.NODE_ENV = 'development';

const app = require('../src/app');
const { getClient, initializeDatabase, closeDatabase } = require('../src/config/database');
const authService = require('../src/services/auth.service');
const groupService = require('../src/services/group.service');

test('persists full user and group member profile details to the database', async (t) => {
  await initializeDatabase();
  const server = app.listen(0);
  await once(server, 'listening');
  const address = server.address();

  t.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await closeDatabase();
    for (const suffix of ['', '-shm', '-wal']) {
      fs.rmSync(`${databasePath}${suffix}`, { force: true });
    }
  });

  const reg = await authService.registerUser({
    email: 'member@example.com',
    password: 'Password123',
    name: 'Original Name',
    defaultCurrency: 'USD',
  });
  assert.equal(reg.user.defaultCurrency, 'USD');
  assert.equal(reg.user.username, 'member');

  const group = await groupService.createGroup({
    name: 'Roommates',
    members: [{ name: 'Original Name', email: 'member@example.com', role: 'ADMIN' }],
  });

  const patchRes = await fetch(`http://127.0.0.1:${address.port}/api/v1/auth/me`, {
    method: 'PATCH',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${reg.token}`,
    },
    body: JSON.stringify({
      name: 'Updated Name',
      email: 'member@example.com',
      upiId: 'updated@okaxis',
      role: 'ADMIN',
      username: 'updated_handle',
      phone: '+91 99999 88888',
      defaultCurrency: 'INR',
      notifyExpenses: false,
      notifySettlements: true,
      sessionId: 'sess_abc12345',
      lastLogin: '2026-12-02T10:00:00.000Z',
    }),
  });
  assert.equal(patchRes.status, 200);
  const patchJson = await patchRes.json();
  assert.equal(patchJson.data.user.name, 'Updated Name');
  assert.equal(patchJson.data.user.upiId, 'updated@okaxis');
  assert.equal(patchJson.data.user.role, 'ADMIN');
  assert.equal(patchJson.data.user.username, 'updated_handle');
  assert.equal(patchJson.data.user.phone, '+91 99999 88888');
  assert.equal(patchJson.data.user.defaultCurrency, 'INR');
  assert.equal(patchJson.data.user.notifyExpenses, false);
  assert.equal(patchJson.data.user.notifySettlements, true);
  assert.equal(patchJson.data.user.sessionId, 'sess_abc12345');

  const meRes = await fetch(`http://127.0.0.1:${address.port}/api/v1/auth/me`, {
    headers: { authorization: `Bearer ${reg.token}` },
  });
  assert.equal(meRes.status, 200);
  const meJson = await meRes.json();
  assert.equal(meJson.data.user.phone, '+91 99999 88888');
  assert.equal(meJson.data.user.upiId, 'updated@okaxis');
  assert.equal(meJson.data.user.username, 'updated_handle');
  assert.equal(meJson.data.user.notifyExpenses, false);

  // Verify group_members row in DB was also synced
  const db = getClient();
  const memberRows = await db.execute({
    sql: 'SELECT name, upi_id, email FROM group_members WHERE group_id = ?',
    args: [group.id],
  });
  assert.equal(memberRows.rows[0].name, 'Updated Name');
  assert.equal(memberRows.rows[0].upi_id, 'updated@okaxis');
  assert.equal(memberRows.rows[0].email, 'member@example.com');
});
