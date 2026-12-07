import { database as db, transaction, postgres } from './database';
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import dotenv from 'dotenv';

dotenv.config();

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

export async function authStatus() { return { configured: Number((await db.query('SELECT COUNT(*) AS count FROM users')).rows[0].count) > 0 }; }
export async function createFirstUser(username: string, password: string) {
  const clean = username.trim();
  if (clean.length < 3 || clean.length > 80) throw new Error('User ID must contain 3 to 80 characters.');
  if (password.length < 10) throw new Error('Password must contain at least 10 characters.');
  const salt = randomBytes(24).toString('hex');
  await transaction(async connection => {
    if (postgres) await connection.query('LOCK TABLE users IN EXCLUSIVE MODE');
    if (Number((await connection.query('SELECT COUNT(*) AS count FROM users')).rows[0].count)) throw new Error('The account is already configured.');
    await connection.query('INSERT INTO users (username, password_hash, salt, created_at) VALUES (?, ?, ?, ?)', [clean, passwordHash(password, salt), salt, new Date().toISOString()]);
  });
}

export async function login(username: string, password: string) {
  const user = (await db.query('SELECT id, username, password_hash, salt FROM users WHERE LOWER(username) = LOWER(?)', [username.trim()])).rows[0] as { id: number; username: string; password_hash: string; salt: string } | undefined;
  if (!user) return null;
  const actual = Buffer.from(passwordHash(password, user.salt), 'hex'); const expected = Buffer.from(user.password_hash, 'hex');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  const token = randomBytes(32).toString('base64url'); const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await db.query('DELETE FROM sessions WHERE expires_at < ?', [new Date().toISOString()]);
  await db.query('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', [hashToken(token), user.id, expires.toISOString()]);
  return { token, expires, user: { id: user.id, username: user.username } };
}
export async function logout(request: Request) { const token = cookieToken(request); if (token) await db.query('DELETE FROM sessions WHERE token_hash = ?', [hashToken(token)]); }
export async function changePassword(userId: number, currentPassword: string, newPassword: string) {
  const user = (await db.query('SELECT password_hash, salt FROM users WHERE id = ?', [userId])).rows[0] as { password_hash: string; salt: string } | undefined;
  if (!user) return false;
  const actual = Buffer.from(passwordHash(currentPassword, user.salt), 'hex'); const expected = Buffer.from(user.password_hash, 'hex');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return false;
  if (newPassword.length < 10) throw new Error('New password must contain at least 10 characters.');
  const salt = randomBytes(24).toString('hex');
  await transaction(async connection => { await connection.query('UPDATE users SET password_hash = ?, salt = ? WHERE id = ?', [passwordHash(newPassword, salt), salt, userId]); await connection.query('DELETE FROM sessions WHERE user_id = ?', [userId]); });
  return true;
}
export async function requireAuth(request: AuthRequest, response: Response, next: NextFunction) {
  const token = cookieToken(request); if (!token) return response.status(401).json({ error: 'Sign in is required.' });
  const row = (await db.query('SELECT users.id, users.username FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.token_hash = ? AND sessions.expires_at > ?', [hashToken(token), new Date().toISOString()])).rows[0] as { id: number; username: string } | undefined;
  if (!row) return response.status(401).json({ error: 'Your session has expired. Sign in again.' });
  request.user = row; next();
}
export function currentUser(request: AuthRequest) { return request.user; }
export async function readState(userId: number, key: string) { return (await db.query('SELECT value, revision FROM app_state WHERE user_id = ? AND key = ?', [userId, key])).rows[0] as { value: string; revision: number } | undefined; }
export async function writeState(userId: number, key: string, value: string, expectedRevision?: number) {
  // A conditional upsert makes revision checks atomic, including concurrent first saves.
  const result = await db.query(`INSERT INTO app_state (user_id, key, value, updated_at, revision)
    SELECT ?, ?, ?, ?, 1 WHERE (CAST(? AS INTEGER) IS NULL OR ? = 0 OR EXISTS (SELECT 1 FROM app_state WHERE user_id = ? AND key = ?))
    ON CONFLICT (user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, revision = app_state.revision + 1
    WHERE (CAST(? AS INTEGER) IS NULL OR app_state.revision = ?)
    RETURNING revision`, [userId, key, value, new Date().toISOString(), expectedRevision ?? null, expectedRevision ?? null, userId, key, expectedRevision ?? null, expectedRevision ?? null]);
  return result.rows[0]?.revision ?? null;
}

export const sessionCookie = (token: string, secure: boolean) => `xbook_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800${secure ? '; Secure' : ''}`;
export const clearSessionCookie = (secure: boolean) => [`xbook_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure ? '; Secure' : ''}`, `autoexport_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure ? '; Secure' : ''}`];
