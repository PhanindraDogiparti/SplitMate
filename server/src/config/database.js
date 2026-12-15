const { createClient } = require('@libsql/client');
const config = require('./index');
const schema = require('../../db/schema');
const { createJsonClient } = require('../../db/jsonAdapter');

let client = null;

function isJsonDatabaseMode() {
  const mode = (process.env.DB_MODE || '').trim().toLowerCase();
  const url = (config.turso.url || '').trim();
  return mode === 'json' || !url || url === 'json';
}

function getClient() {
  if (!client) {
    if (isJsonDatabaseMode()) {
      client = createJsonClient(process.env.JSON_DB_PATH);
      return client;
    }

    const { url, authToken } = config.turso;
    const isLocalFile = url.startsWith('file:');
    if (!isLocalFile && !authToken) {
      throw new Error('TURSO_AUTH_TOKEN is required for a remote Turso database.');
    }

    client = createClient({
      url,
      ...(authToken ? { authToken } : {}),
    });
  }
  return client;
}

function createTestClient(testDbPath) {
  return createClient({
    url: `file:${testDbPath}`,
  });
}

async function initializeDatabase(db = null) {
  const database = db || getClient();

  // Enable WAL mode for better concurrency with local SQLite
  if (!database.isJsonMode && config.turso.url && config.turso.url.startsWith('file:')) {
    await database.execute('PRAGMA journal_mode = WAL');
    await database.execute('PRAGMA busy_timeout = 5000');
  }

  await database.execute('PRAGMA foreign_keys = ON');
  for (const statement of schema) {
    await database.execute(statement);
  }

  if (typeof database.loadInitialData === 'function') {
    await database.loadInitialData();
  }

  const expenseColumns = await database.execute('PRAGMA table_info(expenses)');
  if (!expenseColumns.rows.some((column) => column.name === 'updated_at')) {
    await database.execute(
      "ALTER TABLE expenses ADD COLUMN updated_at TEXT NOT NULL DEFAULT ''",
    );
  }
  await database.execute(
    "UPDATE expenses SET updated_at = created_at WHERE updated_at = ''",
  );

  const userColumns = await database.execute('PRAGMA table_info(users)');
  const existingUserColNames = new Set(userColumns.rows.map((column) => column.name));
  const userMigrations = [
    ['role', "TEXT NOT NULL DEFAULT 'MEMBER'"],
    ['username', 'TEXT'],
    ['phone', 'TEXT'],
    ['default_currency', "TEXT NOT NULL DEFAULT 'INR'"],
    ['notify_expenses', 'INTEGER NOT NULL DEFAULT 1'],
    ['notify_settlements', 'INTEGER NOT NULL DEFAULT 1'],
    ['last_login', 'TEXT'],
    ['session_id', 'TEXT'],
  ];
  for (const [colName, colDef] of userMigrations) {
    if (!existingUserColNames.has(colName)) {
      await database.execute(`ALTER TABLE users ADD COLUMN ${colName} ${colDef}`);
    }
  }

  return database;
}

async function closeDatabase() {
  if (client) {
    await client.close();
    client = null;
  }
}

module.exports = {
  getClient,
  createTestClient,
  initializeDatabase,
  closeDatabase,
};