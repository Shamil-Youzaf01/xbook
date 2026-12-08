import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Request, Response } from 'express';

// TEST_DATABASE_URL must point at an empty, disposable PostgreSQL database.
const directory = mkdtempSync(path.join(tmpdir(), 'xbook-db-'));
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || '';
process.env.DATABASE_PATH = path.join(directory, 'test.db');
delete process.env.RENDER;

test('startup retries temporary connection failures without leaking driver secrets', async () => {
  const { initializeDatabaseWithRetry, databaseFailure } = await import('../database');
  const logs: string[] = [];
  const delays: number[] = [];
  let calls = 0;
  await initializeDatabaseWithRetry(async () => {
    if (++calls < 3) throw new Error('timeout expired postgresql://owner:SECRET@private-host/db');
  }, message => logs.push(message), async delay => { delays.push(delay); });
  assert.equal(calls, 3);
  assert.deepEqual(delays, [2000, 4000]);
  assert.ok(logs.every(message => !/SECRET|private-host|postgresql:/.test(message)));
  calls = 0;
  await assert.rejects(initializeDatabaseWithRetry(async () => {
    calls++;
    throw { code: '28P01', message: 'password SECRET rejected' };
  }, message => logs.push(message), async () => {}));
  assert.equal(calls, 1);
  assert.ok(logs.at(-1)?.includes('authentication failed'));
  calls = 0;
  await assert.rejects(initializeDatabaseWithRetry(async () => {
    calls++;
    throw { code: 'ETIMEDOUT' };
  }, () => {}, async () => {}));
  assert.equal(calls, 3);
  assert.equal(databaseFailure({ code: 'ENOTFOUND' }).retryable, false);
  assert.match(databaseFailure({ code: 'CERT_HAS_EXPIRED' }).summary, /TLS verification failed/);
});

test('accounts, session revocation, schema reinitialization persistence and atomic revisions', async () => {
  const { initializeDatabase, closeDatabase, database } = await import('../database');
  const auth = await import('../authDatabase');
  try {
    await initializeDatabase();
    assert.deepEqual(await auth.authStatus(), { configured: false });
    const setups = await Promise.allSettled([
      auth.createFirstUser('Owner', 'test-password-123'),
      auth.createFirstUser('Other', 'test-password-123'),
    ]);
    assert.equal(setups.filter(result => result.status === 'fulfilled').length, 1);
    assert.equal(await auth.login('Owner', 'wrong-password'), null);
    const session = await auth.login('OWNER', 'test-password-123');
    assert.ok(session);
    const request = { headers: { cookie: `xbook_session=${session.token}` } } as Request;
    let authorized = false;
    await auth.requireAuth(request, {} as Response, () => { authorized = true; });
    assert.ok(authorized);
    const userId = session.user.id;
    assert.equal(await auth.writeState(userId, 'invoices', '[]', 5), null);
    const firstSaves = await Promise.all([
      auth.writeState(userId, 'invoices', '[1]', 0),
      auth.writeState(userId, 'invoices', '[2]', 0),
    ]);
    assert.deepEqual(firstSaves.sort(), [1, null].sort());
    const edits = await Promise.all([
      auth.writeState(userId, 'invoices', '[3]', 1),
      auth.writeState(userId, 'invoices', '[4]', 1),
    ]);
    assert.deepEqual(edits.sort(), [2, null].sort());
    await initializeDatabase();
    assert.equal((await auth.readState(userId, 'invoices'))?.revision, 2);
    assert.equal(await auth.writeState(userId, 'invoices', '[5]'), 3);
    assert.equal(await auth.changePassword(userId, 'wrong-password', 'new-password-123'), false);
    assert.equal(await auth.changePassword(userId, 'test-password-123', 'new-password-123'), true);
    assert.equal((await database.query('SELECT * FROM sessions')).rowCount, 0);
    assert.equal(await auth.login('Owner', 'test-password-123'), null);
    assert.ok(await auth.login('owner', 'new-password-123'));
  } finally {
    await closeDatabase();
    rmSync(directory, { recursive: true, force: true });
  }
});
