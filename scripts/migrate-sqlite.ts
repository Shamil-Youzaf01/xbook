import Database from 'better-sqlite3';
import path from 'node:path';
import { closeDatabase, initializeDatabase, postgres, transaction } from '../database';

// Use a consistent SQLite backup from the old host, not a live database copy.
const sourcePath = process.argv[2];
if (!postgres || !sourcePath) throw new Error('Set DATABASE_URL to Neon and pass the SQLite backup path: npm run migrate:sqlite -- path/to/backup.db');
const source = new Database(path.resolve(sourcePath), { readonly: true, fileMustExist: true });
try {
  await initializeDatabase();
  const users = source.prepare('SELECT id, username, password_hash, salt, created_at FROM users').all() as any[];
  const columns = source.prepare('PRAGMA table_info(app_state)').all() as { name: string }[];
  const states = source.prepare(`SELECT user_id, key, value, updated_at, ${columns.some(column => column.name === 'revision') ? 'revision' : '1 AS revision'} FROM app_state`).all() as any[];
  await transaction(async connection => {
    await connection.query('LOCK TABLE users, sessions, app_state IN EXCLUSIVE MODE');
    for (const table of ['users', 'sessions', 'app_state']) {
      if (Number((await connection.query(`SELECT COUNT(*) AS count FROM ${table}`)).rows[0].count)) throw new Error('Migration requires an empty destination. Existing data will not be overwritten.');
    }
    for (const user of users) await connection.query('INSERT INTO users (id, username, password_hash, salt, created_at) VALUES (?, ?, ?, ?, ?)', [user.id, user.username, user.password_hash, user.salt, user.created_at]);
    for (const state of states) await connection.query('INSERT INTO app_state (user_id, key, value, updated_at, revision) VALUES (?, ?, ?, ?, ?)', [state.user_id, state.key, state.value, state.updated_at, state.revision]);
    await connection.query("SELECT setval(pg_get_serial_sequence('users', 'id'), COALESCE((SELECT MAX(id) FROM users), 1), EXISTS (SELECT 1 FROM users))");
  });
  console.log(`Migrated ${users.length} account(s) and ${states.length} saved record(s). Sign in again with the existing password.`);
} catch (error) {
  // Database errors can include credentials or saved invoice values.
  console.error('Migration failed. Confirm the destination is empty, the backup is valid, and Neon is reachable. No records were committed.');
  process.exitCode = 1;
} finally { source.close(); await closeDatabase(); }
