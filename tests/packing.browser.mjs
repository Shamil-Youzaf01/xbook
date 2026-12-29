import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { INITIAL_DEFAULT_CASE } from '../src/data/defaultCase.ts';
import { findPdfBrowser } from '../pdfExport.ts';

const base = process.env.APP_TEST_URL;
const browser = await chromium.launch({ executablePath: findPdfBrowser(), headless: true });
const directory = mkdtempSync(path.join(tmpdir(), 'xbook-packing-'));
try {
  const context = await browser.newContext({ acceptDownloads: true });
  await context.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
  assert.equal((await context.request.post(base + '/api/auth/setup', { data: {
    username: 'packing-test', password: 'packing-test-password',
  } })).status(), 201);
  assert.equal((await context.request.post(base + '/api/auth/login', { data: {
    username: 'packing-test', password: 'packing-test-password',
  } })).status(), 200);
  const vehicle = { ...INITIAL_DEFAULT_CASE.items[0], id: 'packing-vehicle', units: 2, netWeight: 175, grossWeight: 175 };
  const spares = Array.from({ length: 75 }, (_, index) => ({
    id: 'packing-spare-' + index, itemType: 'spare', description: 'Long sample spare part description for line ' + (index + 2) + ' with mounting fittings and extra components',
    hsCode: '', hsnCode: '', boxCount: 3, units: 4, unitRate: 999, netWeight: 1.25, grossWeight: 1.5, freight: 400, amount: 3996,
  }));
  const invoice = {
    ...INITIAL_DEFAULT_CASE, id: 'packing-customs', workflowId: 'packing-workflow', stage: 'CUSTOMS',
    lcDetails: { lcNo: 'TEST LC', lcDate: '01-12-2026' },
    items: [vehicle, ...spares], packingList: { [spares[0].id]: { carton: 'MANUAL CTN', packages: 2, netWeight: 5, grossWeight: 6 } },
  };
  assert.ok((await context.request.put(base + '/api/state/autoexport_multi_cases_registry_v2', { data: { value: [invoice] } })).ok());
  const page = await context.newPage();
  await page.goto(base + '/?view=invoices&invoice=' + invoice.id + '&tab=documents');
  await page.getByRole('button', { name: 'Packing List', exact: true }).click();
  const downloadButton = page.getByRole('button', { name: 'Download this PDF', exact: true });
  await page.locator('[data-artifact-id="packing"] [data-layout-ready=true]').waitFor();
  const document = page.locator('[data-artifact-id="packing"] article');
  const pages = await document.count();
  assert.ok(pages > 1);
  assert.equal(await document.locator('thead').count(), pages);
  assert.equal(await document.locator('header').count(), pages);
  assert.equal(await document.locator('h2').filter({ hasText: /^PACKING LIST$/ }).count(), 1);
  assert.equal(await document.locator('.packing-document-details').count(), 1);
  assert.equal(await document.first().locator('.packing-document-details').count(), 1);
  assert.equal(await document.first().locator('.packing-continuation-gap').count(), 0);
  assert.ok(await document.evaluateAll(sheets => sheets.slice(1).every(sheet =>
    sheet.querySelector('table').getBoundingClientRect().top - sheet.querySelector('header').getBoundingClientRect().bottom >= 14)));
  const consignee = await document.first().locator('.packing-document-details > div').textContent();
  assert.equal(consignee, 'CONSIGNEE ' + invoice.parties.consignee.name);
  assert.equal(await document.locator('tbody tr').count(), 76);
  assert.deepEqual(await document.locator('tbody tr').first().locator('td').allTextContents(),
    ['1', '', vehicle.modelName, '2', '2', 'UN', '350', '350']);
  assert.equal(await document.locator('tbody tr').nth(1).locator('td').nth(1).textContent(), 'MANUAL CTN');
  assert.equal(await document.locator('tbody tr').nth(2).locator('td').nth(1).textContent(), '3-1 TO 3-3');
  assert.ok(!(await document.allTextContents()).join(' ').includes('FREIGHT'));
  assert.deepEqual(await document.locator('tfoot td').allTextContents(), ['226', '302', '', '800', '725']);
  assert.ok(await document.evaluateAll(sheets => sheets.every(sheet =>
    sheet.querySelector('table').getBoundingClientRect().bottom <= sheet.querySelector('footer').getBoundingClientRect().top + 1)));
  const pending = page.waitForEvent('download');
  await downloadButton.click();
  const file = await pending;
  const filename = path.join(directory, file.suggestedFilename());
  await file.saveAs(filename);
  assert.equal((readFileSync(filename).toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length, pages);
  console.log('PASS multi-page Packing List PDF, repeated headings, blank vehicle cartons, overrides, and exact totals.');
} finally {
  await browser.close();
  rmSync(directory, { recursive: true, force: true });
}
