import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { findPdfBrowser } from '../pdfExport.ts';

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'xbook-lists-'));
const browser = await chromium.launch({ executablePath: findPdfBrowser(), headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1050 }, hasTouch: true });
await context.route(/https:\/\/fonts\.(googleapis|gstatic)\.com\//, route => route.abort());
const page = await context.newPage();
page.setDefaultTimeout(12000);
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const button = name => page.getByRole('button', { name, exact: true });
const nav = async name => {
  if (await page.locator('.mobile-menu').isVisible() && await page.locator('.sidebar').evaluate(el => el.classList.contains('is-collapsed'))) {
    await page.locator('.mobile-menu').click();
  }
  await page.getByRole('navigation').getByRole('button', { name, exact: true }).click();
};
const log = message => console.log('PASS ' + message);
const invoiceRows = () => page.locator('.proforma-list tbody tr');
const actionsMenu = () => page.locator('#invoice-action-options');
const moreButton = row => row.getByRole('button', { name: /^More actions for / });

try {
  await page.goto(process.env.APP_TEST_URL || 'http://127.0.0.1:3100');
  if (await page.getByRole('heading', { name: 'Create the owner account' }).count()) {
    await page.getByLabel('User ID', { exact: true }).fill('qa-lists');
    await page.getByLabel('Password', { exact: true }).fill('QA-list-password-2026');
    await page.getByLabel('Confirm password', { exact: true }).fill('QA-list-password-2026');
    await button('Create account & sign in').click();
  } else if (await page.getByRole('heading', { name: 'Sign in' }).count()) {
    await page.getByLabel('User ID', { exact: true }).fill('qa-lists');
    await page.getByLabel('Password', { exact: true }).fill('QA-list-password-2026');
    await button('Sign in').click();
  }
  await page.getByRole('heading', { name: 'Invoices', exact: true }).waitFor();
  await nav('Consignees');
  const originalCount = await page.locator('.consignee-table tbody tr').count();
  await button('Add consignee').click();
  assert.equal(await page.getByLabel('Phone', { exact: true }).count(), 0);
  assert.equal(await page.getByLabel('Email', { exact: true }).count(), 0);
  await page.getByLabel('Company / consignee name', { exact: false }).fill('QA EXPORT & LOGISTICS INTERNATIONAL');
  await page.getByLabel(/^Address/).fill('Warehouse 42, Harbour district\n' + 'LongAddress'.repeat(14));
  await page.getByLabel('Bank / buyer name', { exact: true }).fill('QA INTERNATIONAL BANK');
  await button('Save consignee').click();
  assert.equal(await page.locator('.consignee-table tbody tr').count(), originalCount + 1);
  await page.getByRole('searchbox', { name: 'Search consignees' }).fill('QA INTERNATIONAL BANK');
  assert.equal(await page.locator('.consignee-table tbody tr').count(), 1);
  assert.match(await page.locator('.directory-count').textContent(), /1 of/);
  await button('Edit QA EXPORT & LOGISTICS INTERNATIONAL').click();
  await page.getByLabel('Company / consignee name', { exact: false }).fill('QA EXPORT & LOGISTICS UPDATED');
  await button('Save consignee').click();
  assert.equal(await page.locator('.consignee-name strong').textContent(), 'QA EXPORT & LOGISTICS UPDATED');
  await page.getByRole('searchbox', { name: 'Search consignees' }).fill('no-such-customer-xyz');
  await page.getByRole('heading', { name: 'No matching consignees' }).waitFor();
  await button('Clear search').click();
  assert.equal(await page.locator('.consignee-table tbody tr').count(), originalCount + 1);
  log('Consignee create, edit, buyer search, result count, and empty-state reset work');
  await nav('Invoices');
  assert.equal(await button('Duplicate').count(), 0);
  await moreButton(invoiceRows().first()).click();
  await actionsMenu().getByRole('button', { name: 'Duplicate', exact: true }).click();
  await page.getByRole('heading', { name: /^Invoice /, level: 1 }).waitFor();
  await nav('Invoices');

  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const row = invoiceRows().first();
    const more = moreButton(row);
    await more.scrollIntoViewIfNeeded();
    const amount = await row.locator('.invoice-list-amount').boundingBox();
    await more.click();
    const menu = actionsMenu();
    await menu.waitFor();
    assert.equal(await menu.getByRole('button').count(), 2);
    const bounds = await menu.boundingBox();
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width);
    assert.deepEqual(await row.locator('.invoice-list-amount').boundingBox(), amount);
    await page.screenshot({ path: path.join(directory, 'invoice-actions-' + width + '.png') });
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden' });
    assert.ok(await more.evaluate(el => el === document.activeElement));
    assert.ok(await page.locator('.invoice-register-table').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  }

  const row = invoiceRows().first();
  const before = await invoiceRows().count();
  const number = await row.locator('.invoice-link').innerText();
  await row.locator('.invoice-consignee').scrollIntoViewIfNeeded();
  const bounds = await row.locator('.invoice-consignee').boundingBox();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 4, bounds.y + bounds.height / 2, { steps: 8 });
  await page.mouse.up();
  assert.equal(await actionsMenu().count(), 0);
  await moreButton(row).click();
  await actionsMenu().getByRole('button', { name: 'Delete', exact: true }).click();
  const confirmation = page.getByRole('dialog', { name: `Delete invoice ${number}?` });
  await confirmation.waitFor();
  const deleteButton = confirmation.getByRole('button', { name: 'Delete invoice', exact: true });
  assert.ok(await deleteButton.isDisabled());
  await confirmation.getByRole('textbox', { name: 'Type delete to confirm' }).fill('wrong');
  assert.ok(await deleteButton.isDisabled());
  await confirmation.getByRole('button', { name: 'Cancel deletion' }).click();
  assert.equal(await invoiceRows().count(), before);
  await moreButton(row).click();
  await actionsMenu().getByRole('button', { name: 'Delete', exact: true }).click();
  await confirmation.getByRole('textbox', { name: 'Type delete to confirm' }).fill('delete');
  await deleteButton.click();
  assert.equal(await invoiceRows().count(), before - 1);
  assert.deepEqual(errors, []);
  log('Three-dot actions, aligned rows, no swipe actions, typed deletion and cancellation work without browser errors');
  console.log('ARTIFACTS ' + directory);
} catch (error) {
  console.log('ARTIFACTS ' + directory);
  await page.screenshot({ path: path.join(directory, 'failure.png') });
  throw error;
} finally { await context.close(); await browser.close(); }
