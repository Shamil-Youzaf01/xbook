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
  await pdfPage.setContent(`<img style="width:700px" src="${dataUrl}">`);
  const pdf = await pdfPage.pdf({ format: 'A4' });
  await pdfPage.close();
  await upload.setInputFiles({ name: 'synthetic-rc.pdf', mimeType: 'application/pdf', buffer: pdf });
  await dialog.getByText('Recognized text', { exact: true }).waitFor({ timeout: 120000 });
  const pdfValues = await dialog.locator('input').evaluateAll(inputs => inputs.map(input => input.value));
  assert.ok(pdfValues.includes('ME1TEST12345678901'), JSON.stringify(pdfValues));
  assert.ok(pdfValues.includes('ENG1234567'), JSON.stringify(pdfValues));
  console.log('PASS PDF upload: PDF rendered locally and Tesseract populated chassis and engine.');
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
