const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { test } = require('node:test');

const databasePath = path.join(os.tmpdir(), `splitmate-auth-otp-${crypto.randomUUID()}.db`);
process.env.TURSO_DATABASE_URL = `file:${databasePath}`;
process.env.TURSO_AUTH_TOKEN = '';
process.env.NODE_ENV = 'development';

const emailService = require('../src/services/email.service');
let lastSentOtp = null;
emailService.sendOTPEmail = async ({ otp }) => {
  lastSentOtp = otp;
  return { success: true };
};
emailService.sendWelcomeEmail = async () => ({ success: true });

const app = require('../src/app');
const { initializeDatabase, closeDatabase } = require('../src/config/database');
const authService = require('../src/services/auth.service');

test('verifies reset-password OTP once and updates the user password', async (t) => {
  await initializeDatabase();

  t.after(async () => {
    await closeDatabase();
    for (const suffix of ['', '-shm', '-wal']) {
      fs.rmSync(`${databasePath}${suffix}`, { force: true });
    }
  });

  await authService.registerUser({
    email: 'user@example.com',
    password: 'OldPassword123',
    name: 'Test User',
  });

  const requested = await authService.requestOTP({
    email: 'User@Example.com',
    purpose: 'reset-password',
  });
  assert.match(requested.otp, /^\d{6}$/);

  await assert.rejects(
    () =>
      authService.verifyOTPAndAuth({
        email: 'user@example.com',
        otp: '000000',
        purpose: 'reset-password',
        password: 'NewPassword123',
      }),
    /Invalid OTP/i,
  );

  const resetResult = await authService.verifyOTPAndAuth({
    email: 'user@example.com',
    otp: requested.otp,
    purpose: 'reset-password',
    password: 'NewPassword123',
  });
  assert.equal(resetResult.success, true);

  // OTP must not be reusable after successful reset
  await assert.rejects(
    () =>
      authService.verifyOTPAndAuth({
        email: 'user@example.com',
        otp: requested.otp,
        purpose: 'reset-password',
        password: 'AnotherPassword123',
      }),
    /OTP not found or expired/i,
  );

  // User can now log in with the new password
  const loginResult = await authService.loginUser({
    email: 'user@example.com',
    password: 'NewPassword123',
  });
  assert.equal(loginResult.user.email, 'user@example.com');
});

test('POST /auth/request-otp and /auth/verify-otp reset password over HTTP', async (t) => {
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

  await authService.registerUser({
    email: 'httpreset@example.com',
    password: 'OldPassword123',
    name: 'HTTP Reset',
  });

  lastSentOtp = null;
  const reqOtpRes = await fetch(`http://127.0.0.1:${address.port}/api/v1/auth/request-otp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'httpreset@example.com', purpose: 'reset-password' }),
  });
  assert.equal(reqOtpRes.status, 200);
  assert.match(String(lastSentOtp), /^\d{6}$/);

  const verifyRes = await fetch(`http://127.0.0.1:${address.port}/api/v1/auth/verify-otp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email: 'httpreset@example.com',
      otp: lastSentOtp,
      purpose: 'reset-password',
      password: 'NewHttpPassword123',
    }),
  });
  assert.equal(verifyRes.status, 200);
  const verifyJson = await verifyRes.json();
  assert.equal(verifyJson.success, true);

  const loginRes = await fetch(`http://127.0.0.1:${address.port}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email: 'httpreset@example.com',
      password: 'NewHttpPassword123',
    }),
  });
  assert.equal(loginRes.status, 200);
});
