import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { findPdfBrowser } from '../pdfExport.ts';
import { INITIAL_DEFAULT_CASE } from '../src/data/defaultCase.ts';
import { CATALOG_CSV_TEMPLATE, parseCatalogCsv } from '../src/utils/catalogCsv.ts';

const base = process.env.APP_TEST_URL || 'http://127.0.0.1:3112';
const browser = await chromium.launch({ executablePath: findPdfBrowser(), headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1050 } });
const page = await context.newPage();
page.setDefaultTimeout(12000);
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xbook-entry-'));
const button = name => page.getByRole('button', { name, exact: true });
const nav = name => page.getByRole('navigation').getByRole('button', { name, exact: true }).click();
try {
  await context.request.post(base + '/api/auth/setup', { data: { username: 'qa-entry', password: 'Entry-test-2026' } });
  const login = await context.request.post(base + '/api/auth/login', { data: { username: 'qa-entry', password: 'Entry-test-2026' } });
  assert.ok(login.ok());
  const catalog = parseCatalogCsv(CATALOG_CSV_TEMPLATE);
  const bike = { ...INITIAL_DEFAULT_CASE.items.find(i => i.itemType !== 'spare'), modelName: 'Classic 350', catalogId: catalog[0].id, colour: 'Black' };
  const spare = { id: 'qa-spare', itemType: 'spare', description: 'Touring seat', hsnCode: '87141090', units: 1, boxCount: 1, netWeight: 3.5, grossWeight: 4.2, unitRate: 0, freight: 0, amount: 0 };
  const invoice = { ...INITIAL_DEFAULT_CASE, id: 'qa-entry', workflowId: undefined, stage: 'PROFORMA', items: [bike, spare] };
  for (const [key, value] of [['autoexport_multi_cases_registry_v2', [invoice]], ['autoexport_master_item_catalog_v1', catalog]]) {
    const prior = await context.request.get(base + '/api/state/' + key);
    const revision = prior.ok() ? (await prior.json()).revision : 0;
    assert.ok((await context.request.put(base + '/api/state/' + key, { data: { value, revision } })).ok());
  }
  async function checkStageLayout() {
    const layout = await page.locator('.invoice-stage-controls').evaluate(controls => {
      const heading = controls.closest('.invoice-heading');
      const right = heading.getBoundingClientRect().right - parseFloat(getComputedStyle(heading).paddingRight);
      const row = controls.querySelector('nav').getBoundingClientRect();
      const actions = controls.querySelector('.invoice-stage-actions').getBoundingClientRect();
      return { width: row.width, height: row.height, right: right - row.right, actionRight: row.right - actions.right, gap: actions.top - row.bottom };
    });
    assert.ok(layout.width <= 230 && layout.height <= 40.5 && Math.abs(layout.right) < 1
      && Math.abs(layout.actionRight) < 1 && layout.gap >= 8, JSON.stringify(layout));
  }
  await page.goto(base);
  await page.locator('.invoice-link').first().click();
  await checkStageLayout();
  await page.getByLabel('Rate line 2', { exact: true }).fill('');
  assert.equal(await page.getByLabel('Rate line 2', { exact: true }).inputValue(), '');
  await page.getByLabel('Rate line 2', { exact: true }).pressSequentially('48');
  await page.getByLabel('Rate line 2', { exact: true }).press('Tab');
  await page.getByLabel('Quantity line 2', { exact: true }).fill('15');
  await page.getByLabel('Quantity line 2', { exact: true }).press('Tab');
  assert.equal(await page.getByLabel('Boxes line 2', { exact: true }).inputValue(), '1');
  await page.getByLabel('Boxes line 2', { exact: true }).fill('4');
  await page.getByLabel('Boxes line 2', { exact: true }).press('Tab');
  assert.match(await page.locator('.entry-table .entry-item').nth(1).textContent(), /720/);
  await page.getByLabel('Colour line 1', { exact: true }).selectOption('Red');
  await button('Edit line ' + bike.id).click();
  const colourField = page.getByRole('combobox', { name: 'Colour', exact: true });
  assert.equal(await colourField.inputValue(), 'Red');
  await colourField.selectOption('__new__');
  await page.getByRole('textbox', { name: 'New colour', exact: true }).fill('Copper');
  await page.getByLabel('Engine type', { exact: true }).selectOption('DIESEL ENGINE');
  await button('Save line item').click();
  assert.equal(await page.getByLabel('Colour line 1', { exact: true }).inputValue(), 'Copper');
  const entryTable = page.getByRole('table', { name: 'Invoice line items' });
  assert.deepEqual(await entryTable.getByRole('columnheader').allTextContents(),
    ['Item', 'Qty', 'Boxes', 'Net (kg)', 'Gross (kg)', 'Unit rate', 'Freight', 'Amount', 'Actions']);
  const desktopGeometry = await entryTable.evaluate(table => {
    const cells = [...table.querySelectorAll('.entry-item')].map(row => [...row.querySelectorAll('td')]);
    return {
      firstRowControlTops: [...cells[0][0].parentElement.querySelectorAll('td .line-input')].map(input => input.getBoundingClientRect().top),
      qtyLefts: cells.map(row => row[0].getBoundingClientRect().left),
      detailsWidth: table.querySelector('.entry-detail-row td').getBoundingClientRect().width,
      tableWidth: table.getBoundingClientRect().width,
    };
  });
  assert.ok(new Set(desktopGeometry.firstRowControlTops).size === 1);
  assert.ok(new Set(desktopGeometry.qtyLefts).size === 1);
  assert.ok(Math.abs(desktopGeometry.tableWidth - desktopGeometry.detailsWidth) <= 1);
  await page.screenshot({ path: path.join(dir, 'invoice-desktop.png') });
  const itemSelect = page.getByRole('combobox', { name: 'Saved item' });
  assert.ok(await button('Add item').isDisabled());
  await itemSelect.fill('touring seat');
  await page.getByRole('listbox', { name: 'Matching items' }).getByRole('option').filter({ hasText: catalog[1].name }).click();
  await button('Add item').click();
  assert.equal(await page.locator('.entry-table .entry-item').count(), 3);
  await itemSelect.fill('royal 350');
  await itemSelect.press('ArrowDown');
  await itemSelect.press('Enter');
  await button('Add item').click();
  assert.equal(await itemSelect.inputValue(), catalog[0].name);
  const secondColour = page.getByLabel('Colour line 4', { exact: true });
  assert.equal(await secondColour.inputValue(), '');
  await secondColour.selectOption('Red');
  assert.equal(await secondColour.getByRole('option', { name: 'Copper', exact: true }).count(), 1);
  assert.equal(await page.getByLabel('Colour line 1', { exact: true }).inputValue(), 'Copper');

  await nav('Items');
  await button('Edit Classic 350').click();
  await page.getByRole('textbox', { name: 'New colour', exact: true }).fill('Blue');
  await button('Add colour').click();
  await button('Remove colour Grey').click();
  await button('Save item').click();
  const classicRow = page.getByRole('row').filter({ hasText: 'Classic 350' });
  assert.match(await classicRow.innerText(), /Blue/);
  assert.doesNotMatch(await classicRow.innerText(), /Grey/);

  await button('Add item').click();
  await page.getByLabel('Item type', { exact: true }).selectOption('spare');
  assert.equal(await page.getByLabel('Make / manufacturer', { exact: false }).count(), 0);
  assert.equal(await page.getByLabel('Default box count').count(), 0);
  await page.getByLabel('Item / model name', { exact: false }).fill('QA Spare');
  await page.getByLabel('HSN code', { exact: false }).fill('001');
  const rate = page.getByLabel('Default unit rate', { exact: false });
  await rate.fill(''); assert.equal(await rate.inputValue(), '');
  await rate.pressSequentially('52'); assert.equal(await rate.inputValue(), '52');
  await button('Save item').click();
  await page.getByRole('button', { name: 'Edit QA Spare', exact: true }).waitFor();
  const download = page.waitForEvent('download'); await button('CSV template').click();
  assert.equal((await download).suggestedFilename(), 'xbook-items-template.csv');
  await page.getByLabel('Import catalog CSV').setInputFiles({ name: 'items.csv', mimeType: 'text/csv', buffer: Buffer.from(CATALOG_CSV_TEMPLATE) });
  await button('Import items').click();
  assert.equal(await page.locator('.data-table tbody tr').count(), 3);
  await page.screenshot({ path: path.join(dir, 'items-desktop.png') });
  await page.waitForTimeout(400);
  await page.reload(); await nav('Invoices'); await page.locator('.invoice-link').first().click();
  assert.equal(await page.getByLabel('Colour line 1', { exact: true }).inputValue(), 'Copper');
  assert.equal(await page.getByLabel('Colour line 4', { exact: true }).inputValue(), 'Red');
  assert.equal(await page.getByLabel('Quantity line 2', { exact: true }).inputValue(), '15');
  assert.equal(await page.getByLabel('Boxes line 2', { exact: true }).inputValue(), '4');
  await page.setViewportSize({ width: 390, height: 844 });
  if (!(await page.locator('.sidebar').evaluate(el => el.classList.contains('is-collapsed')))) await page.getByRole('button', { name: 'Close navigation menu', exact: true }).click();
  await page.waitForTimeout(250);
  assert.equal(await page.getByRole('link', { name: 'Invoices', exact: true }).count(), 1);
  assert.equal(await page.getByRole('heading', { name: 'Invoice ' + invoice.proformaNo, exact: true }).count(), 1);
  assert.equal(await page.locator('[aria-label="Document stages"] [aria-current=step]').textContent(), 'Proforma');
  await checkStageLayout();
  assert.equal(await page.locator('.invoice-topbar').evaluate(el => getComputedStyle(el).borderBottomWidth), '0px');
  const mobileQuantity = await page.getByLabel('Quantity line 1', { exact: true }).boundingBox();
  const mobileBoxes = await page.locator('.entry-item').first().locator('td[data-label="Boxes"]').boundingBox();
  assert.ok(Math.abs(mobileQuantity.x + mobileQuantity.width - mobileBoxes.x) <= 16);
  const mobileTable = await page.locator('.entry-table-wrap').evaluate(el => {
    const right = el.getBoundingClientRect().right;
    return {
      scroll: el.scrollWidth, width: el.clientWidth,
      overflow: [...el.querySelectorAll('*')].filter(node => node.getBoundingClientRect().right > right + 1).slice(0, 8).map(node => [node.tagName, node.className, node.getBoundingClientRect().right - right]),
    };
  });
  assert.ok(mobileTable.scroll <= mobileTable.width + 1, JSON.stringify(mobileTable));
  await page.locator('.entry-item').first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(dir, 'invoice-mobile.png') });
  assert.ok(await page.locator('.app-viewport').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  const catalogKey = base + '/api/state/autoexport_master_item_catalog_v1';
  const currentCatalog = await (await context.request.get(catalogKey)).json();
  const largeCatalog = Array.from({ length: 1000 }, (_, index) => ({
    ...catalog[1], id: 'large-' + index, name: 'Catalog spare ' + index,
    hsCode: '77' + String(index).padStart(4, '0'),
  }));
  assert.ok((await context.request.put(catalogKey, { data: {
    value: [...currentCatalog.value, ...largeCatalog], revision: currentCatalog.revision,
  } })).ok());
  await page.reload();
  await itemSelect.click();
  const results = page.getByRole('listbox', { name: 'Matching items' });
  assert.equal(await results.getByRole('option').count(), 12);
  await results.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await results.getByRole('option').nth(12).waitFor();
  assert.equal(await results.getByRole('option').nth(12).getAttribute('aria-setsize'), String(largeCatalog.length + currentCatalog.value.length));
  await itemSelect.fill('770999');
  assert.equal(await results.getByRole('option').count(), 1);
  await itemSelect.press('Enter');
  assert.equal(await itemSelect.inputValue(), 'Catalog spare 999');
  assert.equal(await results.count(), 0);
  const itemIds = () => page.locator('.entry-item').evaluateAll(rows => rows.map(row => row.dataset.lineId));
  const waitForSavedOrder = async expected => {
    for (let attempt = 0; attempt < 40; attempt++) {
      const response = await context.request.get(base + '/api/state/autoexport_multi_cases_registry_v2');
      const { value } = await response.json();
      if (value[0].items.map(item => item.id).join(',') === expected.join(',')) return;
      await page.waitForTimeout(150);
    }
    assert.fail('Invoice order did not reach the database');
  };
  const originalOrder = await itemIds();
  const firstGrip = button('Reorder line 1');
  const secondGrip = button('Reorder line 2');
  await page.setViewportSize({ width: 1440, height: 1050 });
  await firstGrip.scrollIntoViewIfNeeded();
  await secondGrip.scrollIntoViewIfNeeded();
  const desktopStart = await firstGrip.boundingBox(), desktopEnd = await secondGrip.boundingBox();
  await page.mouse.move(desktopStart.x + desktopStart.width / 2, desktopStart.y + desktopStart.height / 2);
  await page.mouse.down();
  await page.mouse.move(desktopEnd.x + desktopEnd.width / 2, desktopEnd.y + desktopEnd.height / 2, { steps: 10 });
  await page.mouse.up();
  const swapped = [originalOrder[1], originalOrder[0], ...originalOrder.slice(2)];
  assert.deepEqual(await itemIds(), swapped);
  assert.deepEqual(await page.locator('.entry-detail-row').evaluateAll(rows => rows.map(row => row.dataset.lineId)), swapped);
  await waitForSavedOrder(swapped);
  await secondGrip.press('ArrowUp');
  assert.deepEqual(await itemIds(), originalOrder);
  await waitForSavedOrder(originalOrder);

  await page.setViewportSize({ width: 390, height: 844 });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await firstGrip.evaluate(el => {
    el.scrollIntoView({ block: 'start' });
    el.closest('.app-viewport').scrollTop -= 100;
  });
  const mobileStart = await firstGrip.boundingBox(), mobileEnd = await secondGrip.boundingBox();
  const point = box => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  assert.equal(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-line-id]')?.dataset.lineId, point(mobileEnd)), originalOrder[1]);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(mobileStart)] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point(mobileEnd)] });
  await page.locator('.entry-item[data-drop-target=true]').waitFor();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  assert.deepEqual(await itemIds(), swapped);
  await waitForSavedOrder(swapped);
  await page.reload();
  await firstGrip.waitFor();
  assert.deepEqual(await itemIds(), swapped);
  console.log('PASS reorder by mouse, keyboard and touch, preserving the row details and saved order.');
  const selectAll = page.getByRole('checkbox', { name: 'Select all items', exact: true });
  const lineCheckboxes = page.getByRole('checkbox', { name: /^Select line \d+$/ });
  await selectAll.check();
  assert.ok((await lineCheckboxes.evaluateAll(inputs => inputs.map(input => input.checked))).every(Boolean));
  await lineCheckboxes.first().uncheck();
  assert.ok(await selectAll.evaluate(input => input.indeterminate));
  await selectAll.click();
  assert.ok(await selectAll.isChecked());
  await selectAll.uncheck();
  assert.ok((await lineCheckboxes.evaluateAll(inputs => inputs.map(input => input.checked))).every(value => !value));
  assert.ok(await page.getByRole('region', { name: 'Freight allocation' }).getByLabel(/^Total freight \(/).isVisible());
  console.log('PASS mobile select all, partial selection, deselection and dedicated freight section.');
  assert.deepEqual(errors, []);
  console.log('PASS inline entry, saved colours, CSV, mobile and keyboard search in a 1,003-item catalog. Screenshots: ' + dir);
} catch (error) { await page.screenshot({ path: path.join(dir, 'failure.png') }); console.log(await page.locator('[role=dialog]').innerText().catch(() => 'No dialog')); console.log('Failure screenshot: ' + dir); throw error; } finally { await browser.close(); }
