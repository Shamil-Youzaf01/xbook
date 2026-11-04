import Database from 'better-sqlite3';
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import dotenv from 'dotenv';

dotenv.config();

const databasePath = path.resolve(process.env.DATABASE_PATH || 'data/autoexport.db');
mkdirSync(path.dirname(databasePath), { recursive: true });
const db = new Database(databasePath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
  CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, password_hash TEXT NOT NULL, salt TEXT NOT NULL, created_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS app_state (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, key TEXT NOT NULL, value TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (user_id, key));
`);
const stateColumns = db.prepare('PRAGMA table_info(app_state)').all() as { name: string }[];
if (!stateColumns.some(column => column.name === 'revision')) db.exec('ALTER TABLE app_state ADD COLUMN revision INTEGER NOT NULL DEFAULT 1');

type AuthRequest = Request & { user?: { id: number; username: string } };
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const passwordHash = (password: string, salt: string) => scryptSync(password, salt, 64).toString('hex');
const cookieToken = (request: Request) => {
  const cookies = request.headers.cookie?.split(';').map(value => value.trim()) || [];
  for (const name of ['xbook_session', 'autoexport_session']) {
    const cookie = cookies.find(value => value.startsWith(`${name}=`));
    if (cookie) return cookie.slice(name.length + 1);
  }
};

export function authStatus() { return { configured: Number((db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number }).count) > 0 }; }
export function createFirstUser(username: string, password: string) {
  if (authStatus().configured) throw new Error('The account is already configured.');
  const clean = username.trim();
  if (clean.length < 3 || clean.length > 80) throw new Error('User ID must contain 3 to 80 characters.');
  if (password.length < 10) throw new Error('Password must contain at least 10 characters.');
  const salt = randomBytes(24).toString('hex');
  db.prepare('INSERT INTO users (username, password_hash, salt, created_at) VALUES (?, ?, ?, ?)').run(clean, passwordHash(password, salt), salt, new Date().toISOString());
}
export function login(username: string, password: string) {
  const user = db.prepare('SELECT id, username, password_hash, salt FROM users WHERE username = ?').get(username.trim()) as { id: number; username: string; password_hash: string; salt: string } | undefined;
  if (!user) return null;
  const actual = Buffer.from(passwordHash(password, user.salt), 'hex'); const expected = Buffer.from(user.password_hash, 'hex');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  const token = randomBytes(32).toString('base64url'); const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(new Date().toISOString());
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(hashToken(token), user.id, expires.toISOString());
  return { token, expires, user: { id: user.id, username: user.username } };
}
export function logout(request: Request) { const token = cookieToken(request); if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token)); }
export function changePassword(userId: number, currentPassword: string, newPassword: string) {
  const user = db.prepare('SELECT password_hash, salt FROM users WHERE id = ?').get(userId) as { password_hash: string; salt: string } | undefined;
  if (!user) return false;
  const actual = Buffer.from(passwordHash(currentPassword, user.salt), 'hex'); const expected = Buffer.from(user.password_hash, 'hex');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return false;
  if (newPassword.length < 10) throw new Error('New password must contain at least 10 characters.');
  const salt = randomBytes(24).toString('hex');
  db.transaction(() => { db.prepare('UPDATE users SET password_hash = ?, salt = ? WHERE id = ?').run(passwordHash(newPassword, salt), salt, userId); db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId); })();
  return true;
}
export function requireAuth(request: AuthRequest, response: Response, next: NextFunction) {
  const token = cookieToken(request); if (!token) return response.status(401).json({ error: 'Sign in is required.' });
  const row = db.prepare('SELECT users.id, users.username FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.token_hash = ? AND sessions.expires_at > ?').get(hashToken(token), new Date().toISOString()) as { id: number; username: string } | undefined;
  if (!row) return response.status(401).json({ error: 'Your session has expired. Sign in again.' });
  request.user = row; next();
}
export function currentUser(request: AuthRequest) { return request.user; }
export function readState(userId: number, key: string) { return db.prepare('SELECT value, revision FROM app_state WHERE user_id = ? AND key = ?').get(userId, key) as { value: string; revision: number } | undefined; }
export function writeState(userId: number, key: string, value: string, expectedRevision?: number) {
  const existing = readState(userId, key);
  if (!existing) { if (expectedRevision !== undefined && expectedRevision !== 0) return null; db.prepare('INSERT INTO app_state (user_id, key, value, updated_at, revision) VALUES (?, ?, ?, ?, 1)').run(userId, key, value, new Date().toISOString()); return 1; }
  if (expectedRevision !== undefined && expectedRevision !== existing.revision) return null;
  const next = existing.revision + 1; db.prepare('UPDATE app_state SET value = ?, updated_at = ?, revision = ? WHERE user_id = ? AND key = ?').run(value, new Date().toISOString(), next, userId, key); return next;
}
export const sessionCookie = (token: string, secure: boolean) => `xbook_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800${secure ? '; Secure' : ''}`;
export const clearSessionCookie = (secure: boolean) => [`xbook_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure ? '; Secure' : ''}`, `autoexport_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure ? '; Secure' : ''}`];
