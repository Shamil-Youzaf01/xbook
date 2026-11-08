import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
import type { Express } from 'express';
import pptxgen from 'pptxgenjs';

export function findPdfBrowser() {
  const candidates = [process.env.PDF_BROWSER_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    chromium.executablePath(),
  ];
  return candidates.find((candidate): candidate is string => !!candidate && existsSync(candidate));
}

export function registerPdfExport(app: Express) {
  let queue = Promise.resolve();
  app.post(['/api/documents/pdf', '/api/documents/pptx'], async (req, res) => {
    const format = req.path.endsWith('/pptx') ? 'pptx' : 'pdf';
    const label = format.toUpperCase();
    const origin = req.get('origin');
    if (origin && origin !== `${req.protocol}://${req.get('host')}`) return res.status(403).json({ error: 'Use document export from this application.' });
    const html = req.body?.html;
    if (typeof html !== 'string' || !html.trim() || Buffer.byteLength(html) > 8 * 1024 * 1024) return res.status(400).json({ error: 'The document is empty or exceeds the 8 MB export limit.' });
    const images = req.body?.images || {};
    if (typeof images !== 'object' || Array.isArray(images) || Object.keys(images).length > 4) return res.status(400).json({ error: 'The document image list is invalid.' });
    const imageAssets = new Map<string, { contentType: string; body: Buffer }>();
    for (const [url, value] of Object.entries(images)) {
      if (!/^https:\/\/document-assets\.invalid\/\d+$/.test(url) || typeof value !== 'string' || value.length > 1500000) return res.status(400).json({ error: 'A document image is invalid or too large.' });
      const match = value.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
      if (!match) return res.status(400).json({ error: 'Choose PNG, JPEG, or WebP document images.' });
      imageAssets.set(url, { contentType: match[1], body: Buffer.from(match[2], 'base64') });
    }
    const executablePath = findPdfBrowser();
    if (!executablePath) return res.status(503).json({ error: `${label} download requires Chrome or Edge on the server. Install one or set PDF_BROWSER_PATH. Print / Save PDF is still available.` });
    let release!: () => void;
    const turn = new Promise<void>(resolve => { release = resolve; });
    const previous = queue;
    queue = queue.then(() => turn);
    await previous;
    let browser;
    let output: Buffer | undefined;
    try {
      browser = await chromium.launch({ executablePath, headless: true, timeout: 30000 });
      const context = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block', viewport: { width: 794, height: 1123 }, deviceScaleFactor: 2 });
      await context.route('**/*', route => {
        const url = route.request().url(); const asset = imageAssets.get(url);
        if (asset) return route.fulfill(asset);
        return /^(data:|about:)/i.test(url) ? route.continue() : route.abort();
      });
      const page = await context.newPage();
      await page.emulateMedia({ media: 'print' });
      await page.setContent(html, { waitUntil: 'load', timeout: 20000 });
      await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map(image => image.decode().catch(() => undefined))); });
      if (format === 'pdf') {
        output = await page.pdf({ format: 'A4', preferCSSPageSize: true, printBackground: true, tagged: true });
      } else {
        const sheets = page.locator('.invoice-sheet');
        const count = await sheets.count();
        if (!count) throw new Error('No document pages found.');
        const presentation = new pptxgen();
        const width = 210 / 25.4, height = 297 / 25.4;
        presentation.defineLayout({ name: 'A4', width, height });
        presentation.layout = 'A4';
        presentation.title = 'Export document';
        presentation.subject = 'A4 document pages';
        for (let index = 0; index < count; index++) {
          const image = await sheets.nth(index).screenshot({ type: 'png', animations: 'disabled', timeout: 20000 });
          presentation.addSlide().addImage({ data: `image/png;base64,${image.toString('base64')}`, x: 0, y: 0, w: width, h: height, altText: `Document page ${index + 1}` });
        }
        output = await presentation.write({ outputType: 'nodebuffer', compression: true }) as Buffer;
      }
    } catch (error) {
      console.error(`${label} export failed:`, error instanceof Error ? error.message : 'Unknown error');
    } finally { await browser?.close().catch(() => undefined); release(); }
    if (!output) return res.status(500).json({ error: `The ${label} could not be generated. Try Print / Save PDF or retry the download.` });
    res.set({ 'Content-Type': format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'Cache-Control': 'no-store' });
    return res.send(output);
  });
}
