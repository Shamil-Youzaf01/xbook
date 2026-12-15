import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { INITIAL_DEFAULT_CASE } from '../src/data/defaultCase.ts';
import { findPdfBrowser } from '../pdfExport.ts';

const directory = mkdtempSync(path.join(tmpdir(), 'xbook-workspace-'));
const base = 'http://127.0.0.1:3117';
const key = 'autoexport_multi_cases_registry_v2';
const server = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], { env: { ...process.env, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: '3117', DATABASE_URL: '', DATABASE_PATH: path.join(directory, 'test.db'), SETUP_TOKEN: '', RENDER: '' }, stdio: 'ignore' });
let browser;
try {
  for (let attempt = 0; attempt < 80; attempt++) {
    if (await fetch(base + '/health').then(r => r.ok, () => false)) break;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  browser = await chromium.launch({ executablePath: findPdfBrowser(), headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1050 } });
  const page = await context.newPage();
  await context.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  assert.equal((await context.request.post(base + '/api/auth/setup', { data: { username: 'workspace-test', password: 'workspace-test-password' } })).status(), 201);
  assert.equal((await context.request.post(base + '/api/auth/login', { data: { username: 'workspace-test', password: 'workspace-test-password' } })).status(), 200);
  const invoice = { ...structuredClone(INITIAL_DEFAULT_CASE), id: 'workspace-test', workflowId: 'workspace-test', stage: 'PROFORMA', items: [{ ...INITIAL_DEFAULT_CASE.items[0], isVerified: true }], auditLog: [] };
  await context.request.put(`${base}/api/state/${key}`, { data: { value: [invoice] } });
  const state = async () => (await (await context.request.get(`${base}/api/state/${key}`)).json()).value;
  const waitState = async predicate => { for (let attempt = 0; attempt < 40; attempt++) { const value = await state(); if (predicate(value)) return value; await page.waitForTimeout(150); } throw new Error('Expected cloud state was not saved'); };
  await page.goto(base);
  await page.getByRole('button', { name: 'Open ' + invoice.proformaNo, exact: true }).click();
  assert.equal(await page.getByRole('button', { name: 'Install app', exact: true }).count(), 0);
  const manifest = await (await context.request.get(base + '/manifest.webmanifest')).json();
  assert.equal(manifest.display, 'standalone'); assert.equal(manifest.prefer_related_applications, false);
  await page.evaluate(() => navigator.serviceWorker.ready);
  console.log('PASS installable app: standalone manifest and service worker without a header install button.');

  // Retry a failed save without losing the in-memory edit.
  const endpoint = `**/api/state/${key}`;
  const blocked = route => route.request().method() === 'PUT' ? route.abort() : route.continue();
  await context.route(endpoint, blocked);
  await page.getByRole('spinbutton', { name: 'Rate line 1', exact: true }).fill('9999');
  await page.getByRole('spinbutton', { name: 'Rate line 1', exact: true }).blur();
  await page.getByText('Changes need attention', { exact: true }).waitFor();
  assert.notEqual((await state())[0].items[0].unitRate, 9999);
  await context.unroute(endpoint, blocked);
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await waitState(value => value[0].items[0].unitRate === 9999);
  console.log('PASS cloud recovery: failed edit remains available and saves successfully on Retry.');

  // A second edit while a save is in flight must follow the first revision.
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let held = false;
  const slow = async route => { if (route.request().method() === 'PUT' && !held) { held = true; await gate; } await route.continue(); };
  await context.route(endpoint, slow);
  await page.getByRole('spinbutton', { name: 'Rate line 1', exact: true }).fill('1111');
  await page.getByRole('spinbutton', { name: 'Rate line 1', exact: true }).blur();
  await page.waitForTimeout(500);
  await page.getByRole('spinbutton', { name: 'Freight line 1', exact: true }).fill('22');
  await page.getByRole('spinbutton', { name: 'Freight line 1', exact: true }).blur();
  release();
  await waitState(value => value[0].items[0].unitRate === 1111 && value[0].items[0].freight === 22);
  await context.unroute(endpoint, slow);
  assert.equal(await page.getByText('Changes need attention', { exact: true }).count(), 0);
  console.log('PASS serial saving: edits during an in-flight save retain both values without a revision conflict.');
  await page.getByLabel('Select line 1', { exact: true }).check();
  await page.getByLabel('Apply unit rate', { exact: true }).fill('1234');
  await page.getByLabel('Apply line freight', { exact: true }).fill('50');
  await page.getByRole('button', { name: 'Apply to 1 lines', exact: true }).click();
  await waitState(value => value[0].items[0].unitRate === 1234 && value[0].items[0].freight === 50);
  console.log('PASS bulk editing: selected-line pricing updates together.');

  // Empty OCR/manual drafts must not demand HSN, price or identifiers.
  await page.getByRole('button', { name: 'Extract document', exact: true }).click();
  await page.getByRole('button', { name: 'Enter manually', exact: true }).click();
  await page.getByRole('button', { name: 'Save draft', exact: true }).click();
  await waitState(value => value[0].items.length === 2);
  assert.ok((await state())[0].items[1].missingFields.includes('hsnCode'));
  await page.getByRole('button', { name: 'Invoice details', exact: true }).click();
  await page.getByLabel('Currency symbol', { exact: true }).fill('US$');
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'Line items', exact: true }).click();
  await page.getByRole('button', { name: 'Save invoice details', exact: true }).click();
  await waitState(value => value[0].currencySymbol === 'US$');
  console.log('PASS drafts: incomplete vehicle saves and unrelated invoice details can be updated.');

  await page.getByRole('button', { name: 'Preview & print', exact: true }).click();
  await page.getByText('Draft preview — finish these checks before downloading', { exact: true }).waitFor();
  assert.ok(await page.getByRole('button', { name: /^Download document pack/ }).isDisabled());
  await page.getByRole('link', { name: 'Invoices', exact: true }).click();
  await page.getByRole('button', { name: 'More actions for ' + invoice.proformaNo, exact: true }).click();
  assert.deepEqual(await page.locator('#invoice-action-options button').allTextContents(), ['Delete']);
  await page.keyboard.press('Escape');
  console.log('PASS unfinished drafts block downloads and have no duplication or correction action.');

  await page.getByRole('button', { name: 'Create invoice', exact: true }).first().click();
  await page.getByRole('button', { name: 'Add new consignee', exact: true }).click();
  await page.getByLabel(/^New consignee name/).fill('Travel customer');
  await page.getByLabel(/^New consignee address/).fill('Colombo');
  await page.getByRole('dialog').getByRole('button', { name: 'Create invoice', exact: true }).click();
  await waitState(value => value.length === 2 && value[0].parties.consignee.name === 'Travel customer');
  console.log('PASS inline customer creation: saved customer and invoice created without leaving the flow.');
  const records = await state();
  const approvedProforma = { ...invoice, id: 'approved-proforma', workflowId: 'approved-workflow', proformaNo: '099-26-27', commercialInvoiceNo: 'EXP-099-26-27' };
  const approvedCustoms = { ...approvedProforma, id: 'approved-customs', sourceInvoiceId: approvedProforma.id, stage: 'CUSTOMS', lcDetails: { lcNo: 'ARCHIVE-LC', lcDate: '01-12-2026' } };
  await context.request.put(`${base}/api/state/${key}`, { data: { value: [approvedProforma, approvedCustoms, ...records] } });
  await page.reload();
  await page.getByRole('link', { name: 'Invoices', exact: true }).click();
  await page.getByRole('button', { name: 'Open 099-26-27', exact: true }).click();
  const stageNav = page.getByRole('navigation', { name: 'Document stages' });
  await stageNav.evaluate(nav => {
    nav.dataset.switchTest = 'mounted';
    nav.addEventListener('transitionrun', event => {
      if (event.pseudoElement === '::before' && event.propertyName === 'transform') nav.dataset.slideTest = 'running';
    });
  });
  await stageNav.getByRole('button', { name: 'Customs', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.invoice-stage-nav')?.dataset.slideTest === 'running');
  assert.equal(await stageNav.getAttribute('data-switch-test'), 'mounted');
  assert.equal(await stageNav.locator('[aria-current="step"]').textContent(), 'Customs');
  await page.waitForFunction(() => {
    const nav = document.querySelector('.invoice-stage-nav');
    const before = getComputedStyle(nav, '::before');
    return Math.abs(new DOMMatrix(before.transform).m41 - parseFloat(before.width)) < 1;
  });
  await stageNav.getByRole('button', { name: 'Proforma', exact: true }).click();
  assert.equal(await page.getByRole('button', { name: 'Create corrected draft', exact: true }).count(), 0);
  await page.getByRole('link', { name: 'Invoices', exact: true }).click();
  await page.getByRole('button', { name: 'More actions for 099-26-27', exact: true }).click();
  await page.locator('#invoice-action-options').getByRole('button', { name: 'Create corrected draft', exact: true }).click();
  const corrected = await waitState(value => value.length === records.length + 3);
  assert.equal(corrected[0].stage, 'PROFORMA');
  assert.equal(corrected[0].sourceInvoiceId, approvedCustoms.id);
  assert.equal(corrected[0].items[0].chassisNo, approvedCustoms.items[0].chassisNo);
  assert.notEqual(corrected[0].workflowId, approvedProforma.workflowId);
  assert.deepEqual(corrected.find(record => record.id === approvedCustoms.id), approvedCustoms);
  console.log('PASS document correction: a new draft is created and the approved customs record remains unchanged.');

  await page.getByRole('link', { name: 'Invoices', exact: true }).click();
  const dividerAlignment = await page.evaluate(() => {
    const sidebar = document.querySelector('.sidebar .brand').getBoundingClientRect();
    const topbar = document.querySelector('.topbar').getBoundingClientRect();
    return Math.abs(sidebar.bottom - topbar.bottom);
  });
  assert.ok(dividerAlignment < 1, 'Sidebar and main header dividers align');
  await page.screenshot({ path: 'data/workspace-desktop.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await page.screenshot({ path: 'data/workspace-mobile.png' });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.getByRole('button', { name: 'Create invoice', exact: true }).click();
  const createDialog = page.getByRole('dialog', { name: 'Create proforma invoice' });
  await createDialog.getByLabel('Search saved consignees').fill('Travel customer');
  await createDialog.getByRole('button', { name: /Travel customer/ }).click();
  assert.ok(await createDialog.getByRole('button', { name: 'Create invoice', exact: true }).isEnabled());
  await createDialog.getByRole('button', { name: 'Cancel', exact: true }).click();

  for (const section of ['Items', 'Consignees', 'General']) {
    await page.getByRole('button', { name: 'Toggle navigation' }).click();
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: section, exact: true }).click();
    await page.getByRole('heading', { name: section, exact: true, level: 1 }).waitFor();
    assert.ok(await page.locator('.app-viewport').evaluate(viewport => viewport.scrollWidth <= viewport.clientWidth + 1), section);
    assert.equal(await page.getByRole('button', { name: 'Toggle navigation' }).getAttribute('aria-expanded'), 'false');
  }
  const cached = await page.evaluate(async () => { const output = []; for (const name of await caches.keys()) for (const request of await (await caches.open(name)).keys()) output.push(request.url); return output; });
  assert.ok(cached.every(url => url.endsWith('/offline.html')), JSON.stringify(cached));
  assert.deepEqual(errors, []);
  await context.setOffline(true);
  await page.goto(base);
  await page.getByRole('heading', { name: 'You’re offline', exact: true }).waitFor();
  console.log('PASS mobile and privacy: no page overflow, offline screen works, and no private data is in the service-worker cache.');
} finally {
  await browser?.close(); server.kill();
  await new Promise(resolve => server.exitCode !== null ? resolve() : server.once('exit', resolve));
  rmSync(directory, { recursive: true, force: true });
}
