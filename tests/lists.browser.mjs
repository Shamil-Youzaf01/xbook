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
const waitForClosed = async row => { await row.locator('.invoice-actions-default').waitFor(); await page.waitForFunction(el => getComputedStyle(el).opacity === '1', await row.locator('.invoice-actions-default').elementHandle()); };
const waitForOpen = async row => { await page.waitForFunction(el => getComputedStyle(el).opacity === '1', await row.locator('.invoice-actions-delete').elementHandle()); };
async function drag(row, dx, dy = 0, fromLink = false) {
  await row.locator(fromLink ? '.invoice-link' : '.invoice-consignee').scrollIntoViewIfNeeded();
  const target = await row.locator(fromLink ? '.invoice-link' : '.invoice-consignee').boundingBox();
  const bounds = await row.boundingBox();
  const x = fromLink ? target.x + target.width / 2 : bounds.x + Math.min(180, bounds.width * .55);
  const y = target.y + target.height / 2;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, { steps: 8 }); await page.mouse.up();
}
async function checkDeleteAlignment(row, viewport) {
  const result = await row.evaluate(el => {
    const button = el.querySelector('.swipe-delete-button'), icon = button.querySelector('svg').getBoundingClientRect(), label = button.querySelector('span').getBoundingClientRect();
    const rect = button.getBoundingClientRect(), row = el.getBoundingClientRect();
    return { centers: Math.abs(icon.y + icon.height / 2 - label.y - label.height / 2), gap: label.x - icon.right, width: rect.width, height: rect.height, left: rect.left, right: rect.right, rowLeft: row.left, rowRight: row.right };
  });
  assert.ok(result.centers <= 1, JSON.stringify(result));
  assert.ok(result.gap >= 5 && result.gap <= 9);
  assert.ok(Math.abs(result.width - 88) < .5); assert.ok(Math.abs(result.height - 40) < .5);
  assert.ok(result.left >= result.rowLeft && result.right <= result.rowRight && result.right <= viewport.width);
}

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
  await nav('Invoices'); await page.locator('.invoice-actions-default button').filter({has:page.locator('svg.lucide-copy')}).first().click(); await nav('Invoices'); await nav('Consignees');

  for (const viewport of [{ width: 1440, height: 1050 }, { width: 768, height: 1024 }, { width: 390, height: 844 }, { width: 320, height: 740 }]) {
    await page.setViewportSize(viewport);
    if (viewport.width < 768 && !(await page.locator('.sidebar').evaluate(el => el.classList.contains('is-collapsed')))) { await page.locator('.sidebar-collapse').click(); await page.waitForFunction(() => document.querySelector('.sidebar').getBoundingClientRect().right <= 1); }
    const overflow = await page.evaluate(() => document.querySelector('.app-viewport').scrollWidth - document.querySelector('.app-viewport').clientWidth);
    assert.ok(overflow <= 1, 'Consignee directory overflows at ' + viewport.width);
    const fits = await page.locator('.consignee-table').evaluate(el => el.scrollWidth - el.clientWidth);
    assert.ok(fits <= 1, 'Consignee table overflows at ' + viewport.width);
    await page.screenshot({ path: path.join(directory, 'consignees-' + viewport.width + '.png') });

    await nav('Invoices');
    const row = page.locator('.proforma-list tbody tr').first();
    const count = await page.locator('.proforma-list tbody tr').count();
    const more = row.locator('.invoice-actions-default button').last();
    await more.scrollIntoViewIfNeeded();
    const amount = await row.locator('.invoice-list-amount').boundingBox();
    await more.click(); await waitForOpen(row);
    await checkDeleteAlignment(row, viewport);
    const amountAfter = await row.locator('.invoice-list-amount').boundingBox();
    assert.deepEqual(amountAfter, amount, 'Revealing delete must not move invoice values');
    await page.screenshot({ path: path.join(directory, 'invoice-delete-' + viewport.width + '.png') });
    await page.keyboard.press('Escape'); await waitForClosed(row);
    assert.equal(await more.evaluate(el => el === document.activeElement), true);

    await drag(row, -90); await waitForOpen(row);
    await button('Close actions for ' + await row.locator('.invoice-link').innerText()).click(); await waitForClosed(row);
    await drag(row, -90, 0, true); await waitForOpen(row);
    assert.equal(await page.getByRole('heading', { name: 'Invoices', exact: true }).count(), 1, 'Dragging the invoice link must not open it');
    await drag(row, 85); await waitForClosed(row);
    await drag(row, -15); await waitForClosed(row);
    await drag(row, 4, 60); await waitForClosed(row);
    await more.click(); await waitForOpen(row);
    await page.getByRole('searchbox', { name: 'Search invoices' }).click(); await waitForClosed(row);

    await more.click(); await waitForOpen(row);
    const second=page.locator('.proforma-list tbody tr').nth(1);
    await drag(second,-90); await waitForOpen(second); await waitForClosed(row);
    await page.keyboard.press('Escape'); await waitForClosed(second);
    await more.click(); await waitForOpen(row);
    page.once('dialog', dialog => dialog.dismiss());
    await row.locator('.swipe-delete-button').click(); await waitForClosed(row);
    assert.equal(await page.locator('.proforma-list tbody tr').count(), count, 'Cancelling delete must preserve the invoice');
    if (viewport.width === 390) {
      const session = await context.newCDPSession(page);
      async function touchSwipe(dx, dy = 0) {
        const bounds=await row.boundingBox(), target=await row.locator('.invoice-consignee').boundingBox();
        const x=bounds.x+(dx<0?220:70), y=target.y+target.height/2;
        await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
        for(let i=1;i<=8;i++) await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx*i/8,y:y+dy*i/8,id:1}]});
        await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      }
      await touchSwipe(-90); await waitForOpen(row);
      await touchSwipe(85); await waitForClosed(row);
      await touchSwipe(3,60); await waitForClosed(row);
      await session.detach(); log('Real touchscreen swipes open/close actions and vertical gestures stay clear');
    }
    const invoiceOverflow = await page.locator('.proforma-list').evaluate(el => el.scrollWidth - el.clientWidth);
    assert.ok(invoiceOverflow <= 1, 'Invoice list overflows at ' + viewport.width);
    log('Aligned actions, swipe, short/vertical gestures, dismiss, and delete cancellation at ' + viewport.width + 'px');
    await nav('Consignees');
  }
  await page.setViewportSize({ width: 390, height: 844 });
  page.once('dialog', dialog => dialog.accept());
  await button('Delete QA EXPORT & LOGISTICS UPDATED').click();
  assert.equal(await page.locator('.consignee-table tbody tr').count(), originalCount);
  await nav('Invoices');
  const row = page.locator('.proforma-list tbody tr').first(), before = await page.locator('.proforma-list tbody tr').count();
  await row.locator('.invoice-actions-default button').last().click(); await waitForOpen(row);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const transition = await page.locator('.invoice-actions-default').first().evaluate(el => getComputedStyle(el).transitionDuration);
  assert.equal(transition, '0s');
  page.once('dialog', dialog => dialog.accept()); await row.locator('.swipe-delete-button').click();
  assert.equal(await page.locator('.proforma-list tbody tr').count(), before - 1);
  assert.deepEqual(errors, []);
  log('Confirmed deletions and reduced-motion support work without browser errors');
  console.log('ARTIFACTS ' + directory);
} catch (error) {
  console.log('ARTIFACTS ' + directory);
  await page.screenshot({ path: path.join(directory, 'failure.png') });
  throw error;
} finally { await context.close(); await browser.close(); }
