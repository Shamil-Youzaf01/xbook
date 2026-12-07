import Database from 'better-sqlite3';
import pg from 'pg';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import 'dotenv/config';

export interface Connection {
  query(sql: string, values?: unknown[]): Promise<{ rows: any[]; rowCount: number }>;
}

export const postgres = Boolean(process.env.DATABASE_URL);
if (process.env.RENDER && !postgres) throw new Error('DATABASE_URL is required on Render; local SQLite storage is not persistent.');
const pool = postgres ? new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 3, connectionTimeoutMillis: 15000, idleTimeoutMillis: 30000 }) : undefined;
pool?.on('error', () => console.error('An idle database connection failed. The next request will reconnect.'));
let sqlite: Database.Database | undefined;
if (!pool) {
  const filename = path.resolve(process.env.DATABASE_PATH || 'data/autoexport.db');
  mkdirSync(path.dirname(filename), { recursive: true });
  sqlite = new Database(filename);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
}

export const database: Connection = {
  async query(sql, values = []) {
    if (pool) {
      let index = 0;
      const result = await pool.query(sql.replace(/\?/g, () => `$${++index}`), values);
      return { rows: result.rows, rowCount: result.rowCount || 0 };
    }
    await pending;
    return sqliteConnection.query(sql, values);
  },
};

// Serialize SQLite transactions because their callbacks now contain awaits.
let pending = Promise.resolve();
const sqliteConnection: Connection = { async query(sql, values = []) {
  const statement = sqlite!.prepare(sql);
  if (statement.reader) {
    const rows = statement.all(...values);
    return { rows, rowCount: rows.length };
  }
  return { rows: [], rowCount: statement.run(...values).changes };
} };
export async function transaction<T>(callback: (connection: Connection) => Promise<T>): Promise<T> {
  if (pool) {
    const client = await pool.connect();
    const connection: Connection = { async query(sql, values = []) {
      let index = 0;
      const result = await client.query(sql.replace(/\?/g, () => `$${++index}`), values);
      return { rows: result.rows, rowCount: result.rowCount || 0 };
    } };
    try {
      await client.query('BEGIN');
      const result = await callback(connection);
      await client.query('COMMIT');
      return result;
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  }
  const previous = pending;
  let release!: () => void;
  pending = new Promise<void>(resolve => { release = resolve; });
  await previous;
  try {
    sqlite!.exec('BEGIN IMMEDIATE');
    const result = await callback(sqliteConnection);
    sqlite!.exec('COMMIT');
    return result;
  } catch (error) { sqlite!.exec('ROLLBACK'); throw error; }
  finally { release(); }
}

export async function initializeDatabase() {
  await database.query(`CREATE TABLE IF NOT EXISTS users (id ${postgres ? 'SERIAL' : 'INTEGER'} PRIMARY KEY, username TEXT NOT NULL, password_hash TEXT NOT NULL, salt TEXT NOT NULL, created_at TEXT NOT NULL)`);
  await database.query('CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower ON users (LOWER(username))');
  await database.query('CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at TEXT NOT NULL)');
  await database.query('CREATE TABLE IF NOT EXISTS app_state (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, key TEXT NOT NULL, value TEXT NOT NULL, updated_at TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (user_id, key))');
  if (postgres) await database.query('ALTER TABLE app_state ADD COLUMN IF NOT EXISTS revision INTEGER NOT NULL DEFAULT 1');
  else if (!(await database.query('PRAGMA table_info(app_state)')).rows.some(column => column.name === 'revision')) await database.query('ALTER TABLE app_state ADD COLUMN revision INTEGER NOT NULL DEFAULT 1');
}

export async function closeDatabase() { await pool?.end(); sqlite?.close(); }
