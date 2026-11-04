import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { findPdfBrowser } from '../pdfExport.ts';

const browser = await chromium.launch({ executablePath: findPdfBrowser(), headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await context.newPage();
await page.goto(process.env.APP_TEST_URL || 'http://127.0.0.1:3100');
if (await page.getByRole('heading', { name: 'Sign in' }).count()) { await page.getByLabel('User ID').fill('qa-owner'); await page.getByLabel('Password').fill('QA-secure-password-2026'); await page.getByRole('button', { name: 'Sign in' }).click(); }
for (const viewport of [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1440, height: 1050 }]) {
  await page.setViewportSize(viewport); await page.reload(); await page.getByRole('heading', { name: 'Invoices' }).waitFor();
  const overflow = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth); assert.ok(overflow <= 1, `${viewport.width}px viewport overflowed by ${overflow}px`);
  if (viewport.width === 390) { await page.locator('.mobile-menu').click(); await page.waitForTimeout(250); const drawer = await page.locator('.sidebar').boundingBox(); assert.ok(drawer && drawer.x >= -1 && drawer.width <= viewport.width); await page.locator('.sidebar-collapse').click(); await page.getByRole('button', { name: 'Create invoice' }).click(); const modal = await page.locator('.modal-card').boundingBox(); assert.ok(modal && modal.width <= viewport.width); await page.getByRole('button', { name: 'Close' }).click(); }
}
console.log('PASS responsive layouts at 390px, 768px, and 1440px');
await context.close(); await browser.close();
