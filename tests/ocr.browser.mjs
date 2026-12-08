import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { INITIAL_DEFAULT_CASE } from '../src/data/defaultCase.ts';
import { findPdfBrowser } from '../pdfExport.ts';

const directory = mkdtempSync(path.join(tmpdir(), 'xbook-ocr-'));
const base = 'http://127.0.0.1:3116';
const server = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], { env: { ...process.env, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: '3116', DATABASE_URL: '', DATABASE_PATH: path.join(directory, 'test.db'), SETUP_TOKEN: '', RENDER: '' }, stdio: 'ignore' });
let browser;
try {
  let healthy = false;
  for (let attempt = 0; attempt < 80; attempt++) {
    if (await fetch(base + '/health').then(r => r.ok, () => false)) { healthy = true; break; }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert.ok(healthy, 'Test server must start');
  browser = await chromium.launch({ executablePath: findPdfBrowser(), headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  const externalRequests = [], documentUploads = [], errors = [];
  await context.route('**/*', route => {
    const url = route.request().url();
    if (/^https?:/.test(url) && !url.startsWith(base + '/')) { externalRequests.push(url); return route.abort(); }
    if (route.request().method() === 'POST' && /extract|ocr|google|gemini/i.test(url)) documentUploads.push(url);
    return route.continue();
  });
  page.on('pageerror', error => errors.push(error.message));
  assert.equal((await context.request.post(base + '/api/auth/setup', { data: { username: 'ocr-test', password: 'ocr-test-password' } })).status(), 201);
  assert.equal((await context.request.post(base + '/api/auth/login', { data: { username: 'ocr-test', password: 'ocr-test-password' } })).status(), 200);
  const invoice = { ...INITIAL_DEFAULT_CASE, id: 'ocr-test', workflowId: 'ocr-test', stage: 'PROFORMA', items: [], auditLog: [] };
  assert.equal((await context.request.put(base + '/api/state/autoexport_multi_cases_registry_v2', { data: { value: [invoice] } })).status(), 200);
  await page.goto(base);
  await page.getByRole('button', { name: 'Open ' + invoice.proformaNo, exact: true }).click();
  await page.getByRole('button', { name: 'Extract document', exact: true }).click();
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 1800; canvas.height = 850;
    const ctx = canvas.getContext('2d'); ctx.fillStyle = 'white'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'black'; ctx.font = '38px Arial';
    ['REGISTRATION CERTIFICATE', 'Maker Name: TEST MOTORS LTD', 'Model: ROADSTER 350', 'Chassis No: ME1TEST12345678901', 'Engine No: ENG1234567', 'Mfg Date: 08/2023', 'Colour: BLACK', 'Cubic Capacity: 349.32 CC', 'Fuel Type: PETROL'].forEach((line, index) => ctx.fillText(line, 60, 70 + index * 80));
    return canvas.toDataURL('image/png');
  });
  const dialog = page.getByRole('dialog');
  const upload = dialog.locator('input[type=file]');
  await upload.setInputFiles({ name: 'synthetic-rc.png', mimeType: 'image/png', buffer: Buffer.from(dataUrl.split(',')[1], 'base64') });
  await dialog.getByText('Recognized text', { exact: true }).waitFor({ timeout: 120000 });
  const values = await dialog.locator('input').evaluateAll(inputs => inputs.map(input => input.value));
  assert.ok(values.includes('ME1TEST12345678901'), JSON.stringify(values));
  assert.ok(values.includes('ENG1234567'), JSON.stringify(values));
  assert.ok(values.includes('TEST MOTORS LTD'), JSON.stringify(values));
  assert.ok(!values.includes('1500') && !values.includes('180'), 'Missing price and weight must not be invented');
  console.log('PASS image upload: real Tesseract recognized chassis, engine and manufacturer; missing financial fields remain blank.');
  const pdfPage = await context.newPage();
  await pdfPage.setContent([1, 2, 3].map(number => `<section style="break-after:page"><h1>RC DOCUMENT PAGE ${number}</h1><img style="width:700px" src="${dataUrl}"></section>`).join(''));
  const pdf = await pdfPage.pdf({ format: 'A4' });
  await pdfPage.close();
  await upload.setInputFiles({ name: 'synthetic-rc.pdf', mimeType: 'application/pdf', buffer: pdf });
  const viewer = dialog.getByRole('region', { name: 'Source document viewer' });
  await viewer.getByRole('img', { name: 'PDF page 1 of 3', exact: true }).waitFor({ timeout: 30000 });
  const firstPage = await viewer.getByRole('img').getAttribute('src');
  assert.equal(await viewer.getByRole('button', { name: 'Previous PDF page' }).isDisabled(), true);
  await viewer.getByRole('button', { name: 'Next PDF page' }).click();
  await viewer.getByRole('img', { name: 'PDF page 2 of 3', exact: true }).waitFor();
  assert.notEqual(await viewer.getByRole('img').getAttribute('src'), firstPage);
  await viewer.getByRole('button', { name: 'Zoom in document' }).click();
  assert.equal(await viewer.getByText('125%', { exact: true }).count(), 1);
  await viewer.getByRole('button', { name: 'Fit width', exact: true }).click();
  await viewer.getByRole('button', { name: 'Next PDF page' }).click();
  await viewer.getByRole('img', { name: 'PDF page 3 of 3', exact: true }).waitFor();
  assert.equal(await viewer.getByRole('button', { name: 'Next PDF page' }).isDisabled(), true);
  await viewer.getByRole('button', { name: 'Previous PDF page' }).click();
  await viewer.getByRole('img', { name: 'PDF page 2 of 3', exact: true }).waitFor();
  console.log('PASS multi-page preview: all three PDF pages render, navigation boundaries work, zoom and fit-width work during scanning.');
  await dialog.getByText('Recognized text', { exact: true }).waitFor({ timeout: 120000 });
  const pdfValues = await dialog.locator('input').evaluateAll(inputs => inputs.map(input => input.value));
  assert.ok(pdfValues.includes('ME1TEST12345678901'), JSON.stringify(pdfValues));
  assert.ok(pdfValues.includes('ENG1234567'), JSON.stringify(pdfValues));
  console.log('PASS PDF upload: three-page PDF rendered locally and Tesseract populated chassis and engine.');
  await page.setViewportSize({ width: 390, height: 844 });
  await viewer.getByRole('button', { name: 'Next PDF page' }).click();
  await viewer.getByRole('img', { name: 'PDF page 3 of 3', exact: true }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await page.screenshot({ path: 'data/ocr-preview-mobile.png' });
  await page.setViewportSize({ width: 1440, height: 1050 });
  await page.screenshot({ path: 'data/ocr-preview-desktop.png' });
  const longPdfPage = await context.newPage();
  await longPdfPage.setContent([1, 2, 3, 4, 5, 6].map(number => `<section style="break-after:page"><h1>RC PAGE ${number}</h1></section>`).join(''));
  const longPdf = await longPdfPage.pdf({ format: 'A4' });
  await longPdfPage.close();
  await upload.setInputFiles({ name: 'six-pages.pdf', mimeType: 'application/pdf', buffer: longPdf });
  await viewer.getByRole('img', { name: 'PDF page 1 of 6', exact: true }).waitFor();
  await dialog.getByRole('alert').filter({ hasText: 'no more than 5 pages' }).waitFor();
  for (let index = 0; index < 5; index++) await viewer.getByRole('button', { name: 'Next PDF page' }).click();
  await viewer.getByRole('img', { name: 'PDF page 6 of 6', exact: true }).waitFor();
  console.log('PASS preview independence: a six-page PDF remains viewable even when it exceeds the five-page OCR limit.');
  await upload.setInputFiles({ name: 'replacement.png', mimeType: 'image/png', buffer: Buffer.from(dataUrl.split(',')[1], 'base64') });
  await viewer.getByRole('img', { name: 'Document Scan', exact: true }).waitFor();
  assert.equal(await viewer.getByText('Page 6 of 6', { exact: true }).count(), 0);
  await dialog.getByText('Recognized text', { exact: true }).waitFor({ timeout: 120000 });
  console.log('PASS mobile preview and replacement upload: no horizontal page overflow; old PDF pages reset.');
  assert.deepEqual(documentUploads, []);
  // Font stylesheet requests are unrelated to OCR; OCR assets must all be self-hosted.
  assert.ok(externalRequests.every(url => /fonts\.(googleapis|gstatic)\.com/.test(url)), externalRequests.join('\n'));
  assert.deepEqual(errors, []);
  console.log('PASS privacy: no document upload or external OCR request, including with third-party requests blocked.');
} finally {
  await browser?.close();
  server.kill();
  await new Promise(resolve => server.exitCode !== null ? resolve() : server.once('exit', resolve));
  rmSync(directory, { recursive: true, force: true });
}
