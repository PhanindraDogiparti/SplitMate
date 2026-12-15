const fs = require('fs');
const path = require('path');
const { createClient } = require('@libsql/client');

const DEFAULT_JSON_PATH = path.resolve(__dirname, '../data/db.json');

const TABLES = [
  'users',
  'user_sessions',
  'otp_codes',
  'groups',
  'group_members',
  'expenses',
  'expense_splits',
  'expense_payers',
  'expense_comments',
  'settlements',
  'group_share_tokens',
  'activity_notifications',
];

const WRITE_SQL_RE = /^\s*(INSERT|UPDATE|DELETE|REPLACE|ALTER|DROP)\b/i;

function isWriteStatement(stmt) {
  const sql = typeof stmt === 'string' ? stmt : stmt?.sql;
  return typeof sql === 'string' && WRITE_SQL_RE.test(sql);
}

function createEmptyStore() {
  const store = {};
  for (const table of TABLES) {
    store[table] = [];
  }
  return store;
}

function ensureDir(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
}

async function persistToJson(rawClient, filePath) {
  ensureDir(filePath);
  const snapshot = createEmptyStore();

  for (const table of TABLES) {
    try {
      const res = await rawClient.execute(`SELECT * FROM ${table}`);
      snapshot[table] = res.rows.map((row) => ({ ...row }));
    } catch {
      snapshot[table] = [];
    }
  }

  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(snapshot, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

async function loadFromJson(rawClient, filePath) {
  if (!fs.existsSync(filePath)) {
    await persistToJson(rawClient, filePath);
    return;
  }

  let parsed;
  try {
    const content = fs.readFileSync(filePath, 'utf8').trim();
    parsed = content ? JSON.parse(content) : createEmptyStore();
  } catch {
    parsed = createEmptyStore();
  }

  await rawClient.execute('PRAGMA foreign_keys = OFF');
  try {
    for (const table of TABLES) {
      const rows = Array.isArray(parsed[table]) ? parsed[table] : [];
      if (rows.length === 0) continue;

      for (const row of rows) {
        const cols = Object.keys(row);
        if (cols.length === 0) continue;
        const placeholders = cols.map(() => '?').join(', ');
        const args = cols.map((col) => (row[col] === undefined ? null : row[col]));
        await rawClient.execute({
          sql: `INSERT OR IGNORE INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`,
          args,
        });
      }
    }
  } finally {
    await rawClient.execute('PRAGMA foreign_keys = ON');
  }
}

function createJsonClient(jsonPath = DEFAULT_JSON_PATH) {
  const rawClient = createClient({ url: ':memory:' });
  let initialized = false;
  let writeQueue = Promise.resolve();

  function enqueuePersist() {
    writeQueue = writeQueue.then(() => persistToJson(rawClient, jsonPath));
    return writeQueue;
  }

  return {
    isJsonMode: true,
    jsonPath,

    async loadInitialData() {
      if (initialized) return;
      await loadFromJson(rawClient, jsonPath);
      initialized = true;
    },

    async execute(stmt) {
      const res = await rawClient.execute(stmt);
      if (initialized && isWriteStatement(stmt)) {
        await enqueuePersist();
      }
      return res;
    },

    async batch(stmts, mode) {
      const res = await rawClient.batch(stmts, mode);
      if (initialized && Array.isArray(stmts) && stmts.some(isWriteStatement)) {
        await enqueuePersist();
      }
      return res;
    },

    async transaction(mode) {
      const tx = await rawClient.transaction(mode);
      let hasWrites = false;

      return {
        async execute(stmt) {
          if (isWriteStatement(stmt)) hasWrites = true;
          return tx.execute(stmt);
        },
        async batch(stmts) {
          if (Array.isArray(stmts) && stmts.some(isWriteStatement)) hasWrites = true;
          return tx.batch(stmts);
        },
        async commit() {
          const res = await tx.commit();
          if (initialized && hasWrites) {
            await enqueuePersist();
          }
          return res;
        },
        async rollback() {
          return tx.rollback();
        },
        close() {
          return tx.close();
        },
      };
    },

    async close() {
      await writeQueue;
      return rawClient.close();
    },
  };
}

module.exports = {
  createJsonClient,
  DEFAULT_JSON_PATH,
};
