const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { getClient } = require('../config/database');
const { ApiError } = require('../utils/errors');
const { generateId, timestamp, generateOTP } = require('../utils/helpers');
const config = require('../config');

const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;
let userProfileColumnsEnsured = false;

async function ensureOtpTable(db) {
  await db.execute(`CREATE TABLE IF NOT EXISTS otp_codes (
    email TEXT NOT NULL,
    purpose TEXT NOT NULL,
    otp TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    PRIMARY KEY (email, purpose)
  )`);
}

async function ensureUserProfileColumns(db) {
  if (userProfileColumnsEnsured) return;
  const userColumns = await db.execute('PRAGMA table_info(users)');
  const existingCols = new Set(userColumns.rows.map((column) => column.name));
  const migrations = [
    ['role', "TEXT NOT NULL DEFAULT 'MEMBER'"],
    ['username', 'TEXT'],
    ['phone', 'TEXT'],
    ['default_currency', "TEXT NOT NULL DEFAULT 'INR'"],
    ['notify_expenses', 'INTEGER NOT NULL DEFAULT 1'],
    ['notify_settlements', 'INTEGER NOT NULL DEFAULT 1'],
    ['last_login', 'TEXT'],
    ['session_id', 'TEXT'],
  ];
  for (const [colName, colDef] of migrations) {
    if (!existingCols.has(colName)) {
      await db.execute(`ALTER TABLE users ADD COLUMN ${colName} ${colDef}`);
    }
  }
  userProfileColumnsEnsured = true;
}

function formatUserProfile(row) {
  const email = row.email || '';
  const defaultUsername = email
    ? email.split('@')[0].replace(/[^a-zA-Z0-9._-]/g, '')
    : '';
  return {
    id: row.id,
    email,
    name: row.name,
    upiId: row.upi_id ?? null,
    avatarUrl: row.avatar_url ?? null,
    role: row.role === 'ADMIN' ? 'ADMIN' : 'MEMBER',
    username: row.username || defaultUsername,
    phone: row.phone ?? '',
    defaultCurrency: row.default_currency || 'INR',
    notifyExpenses: row.notify_expenses === undefined || row.notify_expenses === null
      ? true
      : Boolean(row.notify_expenses),
    notifySettlements: row.notify_settlements === undefined || row.notify_settlements === null
      ? true
      : Boolean(row.notify_settlements),
    lastLogin: row.last_login ?? null,
    sessionId: row.session_id ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function registerUser({ email, password, name, upiId, defaultCurrency, username, phone }) {
  const db = getClient();
  await ensureUserProfileColumns(db);
  const normalizedEmail = email.trim().toLowerCase();

  const existingUser = await db.execute({
    sql: 'SELECT id FROM users WHERE lower(email) = ?',
    args: [normalizedEmail],
  });

  if (existingUser.rows.length > 0) {
    throw ApiError.conflict('Email already registered');
  }

  const passwordHash = await bcrypt.hash(password, config.bcrypt.saltRounds);
  const userId = generateId();
  const createdAt = timestamp();
  const normalizedUsername =
    username?.trim().toLowerCase() ||
    normalizedEmail.split('@')[0].replace(/[^a-zA-Z0-9._-]/g, '');
  const normalizedCurrency = defaultCurrency?.trim().toUpperCase() || 'INR';
  const normalizedRole = 'MEMBER';

  await db.execute({
    sql: `INSERT INTO users (
      id, email, password_hash, name, upi_id, role, username, phone,
      default_currency, notify_expenses, notify_settlements, last_login,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?)`,
    args: [
      userId,
      normalizedEmail,
      passwordHash,
      name,
      upiId?.trim() || null,
      normalizedRole,
      normalizedUsername || null,
      phone?.trim() || null,
      normalizedCurrency,
      createdAt,
      createdAt,
      createdAt,
    ],
  });

  const token = generateToken({ id: userId, email: normalizedEmail, name });
  const createdUser = await getUserById(userId);

  return {
    user: formatUserProfile(createdUser),
    token,
  };
}

async function loginUser({ email, password }) {
  const db = getClient();
  await ensureUserProfileColumns(db);
  const normalizedEmail = email.trim().toLowerCase();

  const result = await db.execute({
    sql: 'SELECT * FROM users WHERE lower(email) = ?',
    args: [normalizedEmail],
  });

  if (result.rows.length === 0) {
    throw ApiError.unauthorized('Invalid email or password');
  }

  const user = result.rows[0];
  const validPassword = await bcrypt.compare(password, user.password_hash);

  if (!validPassword) {
    throw ApiError.unauthorized('Invalid email or password');
  }

  const loginTime = timestamp();
  user.last_login = loginTime;
  void db.execute({
    sql: 'UPDATE users SET last_login = ? WHERE id = ?',
    args: [loginTime, user.id],
  }).catch(() => {});

  const token = generateToken({ id: user.id, email: user.email, name: user.name });

  return {
    user: formatUserProfile(user),
    token,
  };
}

async function getUserById(userId) {
  const db = getClient();
  await ensureUserProfileColumns(db);

  const result = await db.execute({
    sql: `SELECT id, email, name, upi_id, avatar_url, role, username, phone,
      default_currency, notify_expenses, notify_settlements, last_login, session_id,
      created_at, updated_at
      FROM users WHERE id = ?`,
    args: [userId],
  });

  if (result.rows.length === 0) {
    throw ApiError.notFound('User not found');
  }

  return result.rows[0];
}

async function updateUserProfile(userId, updates) {
  const db = getClient();
  await ensureUserProfileColumns(db);

  const existingUser = await getUserById(userId);
  const oldEmail = String(existingUser.email || '').trim().toLowerCase();

  const fieldMap = {
    name: 'name',
    fullName: 'name',
    email: 'email',
    upiId: 'upi_id',
    upi_id: 'upi_id',
    avatarUrl: 'avatar_url',
    avatar_url: 'avatar_url',
    role: 'role',
    username: 'username',
    phone: 'phone',
    defaultCurrency: 'default_currency',
    default_currency: 'default_currency',
    notifyExpenses: 'notify_expenses',
    notify_expenses: 'notify_expenses',
    notifySettlements: 'notify_settlements',
    notify_settlements: 'notify_settlements',
    lastLogin: 'last_login',
    last_login: 'last_login',
    sessionId: 'session_id',
    session_id: 'session_id',
  };

  const assignments = new Map();
  let nextEmail = oldEmail;
  let nextName = existingUser.name;
  let nextUpi = existingUser.upi_id;

  for (const [key, rawValue] of Object.entries(updates || {})) {
    const dbCol = fieldMap[key];
    if (!dbCol || rawValue === undefined) continue;

    if (dbCol === 'email') {
      const normalized = String(rawValue).trim().toLowerCase();
      if (normalized && normalized !== oldEmail) {
        const conflict = await db.execute({
          sql: 'SELECT id FROM users WHERE lower(email) = ? AND id != ?',
          args: [normalized, userId],
        });
        if (conflict.rows.length > 0) {
          throw ApiError.conflict('Email already registered');
        }
        nextEmail = normalized;
        assignments.set(dbCol, normalized);
      }
    } else if (dbCol === 'name') {
      const trimmed = String(rawValue).trim();
      if (trimmed) {
        nextName = trimmed;
        assignments.set(dbCol, trimmed);
      }
    } else if (dbCol === 'upi_id') {
      const trimmed = rawValue === null ? null : String(rawValue).trim() || null;
      nextUpi = trimmed;
      assignments.set(dbCol, trimmed);
    } else if (dbCol === 'role') {
      assignments.set(dbCol, rawValue === 'ADMIN' ? 'ADMIN' : 'MEMBER');
    } else if (dbCol === 'default_currency') {
      assignments.set(dbCol, String(rawValue).trim().toUpperCase() || 'INR');
    } else if (dbCol === 'notify_expenses' || dbCol === 'notify_settlements') {
      assignments.set(dbCol, rawValue ? 1 : 0);
    } else if (dbCol === 'username') {
      assignments.set(dbCol, String(rawValue).trim().toLowerCase() || null);
    } else if (dbCol === 'phone') {
      assignments.set(dbCol, String(rawValue).trim() || null);
    } else {
      assignments.set(dbCol, rawValue === null ? null : String(rawValue).trim() || null);
    }
  }

  if (assignments.size === 0) {
    throw ApiError.badRequest('No valid fields to update');
  }

  const setClauses = [];
  const args = [];
  for (const [col, val] of assignments.entries()) {
    setClauses.push(`${col} = ?`);
    args.push(val);
  }
  setClauses.push('updated_at = ?');
  args.push(timestamp());
  args.push(userId);

  const transaction = await db.transaction('write');
  try {
    await transaction.execute({
      sql: `UPDATE users SET ${setClauses.join(', ')} WHERE id = ?`,
      args,
    });

    // Keep group_members rows in sync when name, email, or UPI ID changes.
    if (assignments.has('name') || assignments.has('upi_id') || assignments.has('email')) {
      await transaction.execute({
        sql: `UPDATE group_members
          SET name = ?, upi_id = ?, email = ?
          WHERE lower(email) = ?`,
        args: [nextName, nextUpi, nextEmail, oldEmail],
      });
    }

    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }

  return getUserById(userId);
}

async function changePassword(userId, currentPassword, newPassword) {
  const db = getClient();

  const result = await db.execute({
    sql: 'SELECT password_hash FROM users WHERE id = ?',
    args: [userId],
  });

  if (result.rows.length === 0) {
    throw ApiError.notFound('User not found');
  }

  const validPassword = await bcrypt.compare(currentPassword, result.rows[0].password_hash);
  if (!validPassword) {
    throw ApiError.unauthorized('Current password is incorrect');
  }

  const passwordHash = await bcrypt.hash(newPassword, config.bcrypt.saltRounds);

  await db.execute({
    sql: 'UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?',
    args: [passwordHash, timestamp(), userId],
  });

  return { success: true };
}

function generateToken(payload) {
  return jwt.sign(
    { userId: payload.id, email: payload.email, name: payload.name },
    config.jwt.secret,
    { expiresIn: config.jwt.expiresIn }
  );
}

function verifyToken(token) {
  return jwt.verify(token, config.jwt.secret);
}

async function storeOTP(email, otp, purpose = 'login') {
  const db = getClient();
  await ensureOtpTable(db);
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const normalizedPurpose = String(purpose || 'login').trim();
  const expiresAt = Date.now() + OTP_TTL_MS;

  await db.execute({
    sql: `INSERT OR REPLACE INTO otp_codes (email, purpose, otp, expires_at, attempts, created_at)
      VALUES (?, ?, ?, ?, 0, ?)`,
    args: [normalizedEmail, normalizedPurpose, String(otp), expiresAt, timestamp()],
  });
}

async function verifyOTP(email, otp, purpose = 'login') {
  const db = getClient();
  await ensureOtpTable(db);
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const normalizedPurpose = String(purpose || 'login').trim();
  const normalizedOtp = String(otp || '').trim();

  const result = await db.execute({
    sql: 'SELECT otp, expires_at, attempts FROM otp_codes WHERE email = ? AND purpose = ?',
    args: [normalizedEmail, normalizedPurpose],
  });

  if (result.rows.length === 0) {
    return { valid: false, error: 'OTP not found or expired' };
  }

  const stored = result.rows[0];
  if (Date.now() > Number(stored.expires_at)) {
    await db.execute({
      sql: 'DELETE FROM otp_codes WHERE email = ? AND purpose = ?',
      args: [normalizedEmail, normalizedPurpose],
    });
    return { valid: false, error: 'OTP expired' };
  }

  if (Number(stored.attempts) >= MAX_OTP_ATTEMPTS) {
    await db.execute({
      sql: 'DELETE FROM otp_codes WHERE email = ? AND purpose = ?',
      args: [normalizedEmail, normalizedPurpose],
    });
    return { valid: false, error: 'Too many attempts' };
  }

  await db.execute({
    sql: 'UPDATE otp_codes SET attempts = attempts + 1 WHERE email = ? AND purpose = ?',
    args: [normalizedEmail, normalizedPurpose],
  });

  const storedBuf = Buffer.from(String(stored.otp || ''), 'utf8');
  const inputBuf = Buffer.from(normalizedOtp, 'utf8');
  const isMatch =
    storedBuf.length === inputBuf.length &&
    crypto.timingSafeEqual(storedBuf, inputBuf);

  if (!isMatch) {
    return { valid: false, error: 'Invalid OTP' };
  }

  await db.execute({
    sql: 'DELETE FROM otp_codes WHERE email = ? AND purpose = ?',
    args: [normalizedEmail, normalizedPurpose],
  });
  return { valid: true };
}

async function applyPasswordReset(email, password) {
  if (!password) {
    throw ApiError.badRequest('New password is required');
  }

  const db = getClient();
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const passwordHash = await bcrypt.hash(password, config.bcrypt.saltRounds);

  const result = await db.execute({
    sql: 'UPDATE users SET password_hash = ?, updated_at = ? WHERE lower(email) = ?',
    args: [passwordHash, timestamp(), normalizedEmail],
  });

  if (result.rowsAffected === 0) {
    throw ApiError.notFound('User not found');
  }

  return { success: true, message: 'Password reset successful' };
}

async function requestOTP({ email, purpose = 'login' }) {
  const otp = generateOTP(config.otp.length);
  await storeOTP(email, otp, purpose);

  return { success: true, message: 'OTP sent to email', otp };
}

async function verifyOTPAndAuth({ email, otp, purpose = 'login', name, password, upiId, defaultCurrency }) {
  const verification = await verifyOTP(email, otp, purpose);

  if (!verification.valid) {
    throw ApiError.badRequest(verification.error);
  }

  if (purpose === 'register') {
    return registerUser({ email, password, name, upiId, defaultCurrency });
  }

  if (purpose === 'reset-password') {
    return applyPasswordReset(email, password);
  }

  throw ApiError.badRequest('Invalid OTP purpose');
}

async function resetPasswordWithOTP({ email, otp, password }) {
  const verification = await verifyOTP(email, otp, 'reset-password');

  if (!verification.valid) {
    throw ApiError.badRequest(verification.error);
  }

  return applyPasswordReset(email, password);
}

module.exports = {
  registerUser,
  loginUser,
  getUserById,
  updateUserProfile,
  formatUserProfile,
  changePassword,
  generateToken,
  verifyToken,
  requestOTP,
  verifyOTPAndAuth,
  resetPasswordWithOTP,
};