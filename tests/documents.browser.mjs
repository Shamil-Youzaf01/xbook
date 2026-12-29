import { calculateCaseSummary, calculatePerKgRate, formatCurrency, formatWeight } from '../src/utils/calculations.ts';
import { INITIAL_CATALOG } from '../src/data/defaultCatalog.ts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { chromium } from 'playwright-core';
import { unzipSync } from 'fflate';
import { findPdfBrowser } from '../pdfExport.ts';

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'autoexport-workflow-'));
const browser = await chromium.launch({ executablePath: findPdfBrowser(), headless: true });
const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 1050 } });
await context.route(/https:\/\/fonts\.(googleapis|gstatic)\.com\//, route => route.abort());
const page = await context.newPage();
const exceptions = [];
const exportPayloads = [];
page.on('pageerror', error => exceptions.push(error.message));
page.on('request', request => { if (request.url().endsWith('/api/documents/pdf') && request.method() === 'POST') exportPayloads.push(request.postDataJSON()); });
const log = message => console.log(`PASS ${message}`);
const nav = name => page.getByRole('navigation').getByRole('button', { name, exact: true }).click();
const button = name => page.getByRole('button', { name, exact: true });
const field = name => name.startsWith('Upload ') ? page.getByLabel(name, { exact: true }) : page.locator('label').filter({ has: page.locator('span').filter({ hasText: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}(?: \\*)?$`) }) }).locator('input,select,textarea').last();
const databaseValue = key => page.evaluate(async key => { const response = await fetch(`/api/state/${key}`); return (await response.json()).value; }, key);
const data = () => databaseValue('autoexport_multi_cases_registry_v2');
async function preview() { await button('Preview & print').click(); await page.locator('.document-download-actions .primary-button:enabled').first().waitFor(); }
async function checkPages() {
  const result = await page.evaluate(() => [...document.querySelectorAll('[data-artifact-id] .reference-invoice:not(.invoice-measure) > .invoice-sheet')].map(sheet => ({
    overflow: sheet.querySelector('.invoice-page-main').lastElementChild.getBoundingClientRect().bottom - sheet.querySelector('footer').getBoundingClientRect().top,
    header: !!sheet.querySelector('.uploaded-document-header img'), footer: !!sheet.querySelector('.uploaded-document-footer img'),
    font: [...sheet.querySelectorAll('*')].filter(el => el.textContent.trim()).every(el => getComputedStyle(el).fontFamily.includes('Times New Roman')),
  })));
  assert.ok(result.length > 0); assert.ok(result.every(p => p.overflow <= 1), JSON.stringify(result));
  assert.ok(result.every(p => p.header && p.footer && p.font)); log(`Repeated uploaded stationery and page fit verified on ${result.length} pages`);
}
async function downloadStage(expectedCount, name) {
  const failure = page.locator('.document-studio [role=alert]').waitFor({ state: 'visible', timeout: 180000 }).then(async () => { throw new Error(await page.locator('.document-studio [role=alert]').textContent()); }, () => new Promise(() => {}));
  const pending = Promise.race([page.waitForEvent('download', { timeout: 180000 }), failure]); await button(`Download document pack (${expectedCount})`).click();
  const download = await pending; const file = path.join(directory, `${name}-${download.suggestedFilename()}`); await download.saveAs(file);
  const bytes = fs.readFileSync(file);
  if (expectedCount === 1) { assert.ok(bytes.subarray(0,4).toString() === '%PDF'); log('Customs document downloads as a PDF'); return; }
  const files = unzipSync(bytes); assert.equal(Object.keys(files).length, expectedCount);
  for (const [filename, pdf] of Object.entries(files)) { assert.equal(Buffer.from(pdf.subarray(0,4)).toString(), '%PDF'); fs.writeFileSync(path.join(directory, filename), pdf); }
  log(`${name} ZIP contains ${expectedCount} individual PDF files`); return files;
}

async function downloadPowerPoint(buttonName, expectedFiles, name) {
  const expectedPages = await page.locator('.document-preview .reference-invoice:not(.invoice-measure) > .invoice-sheet').count();
  const expectedDocuments = await page.locator(expectedFiles === 1 ? '.document-preview[data-artifact-id]' : '[data-artifact-id]').evaluateAll(roots => roots.map(root => {
    const result=[];
    for(const sheet of root.querySelectorAll('article.invoice-sheet')) { const walker=document.createTreeWalker(sheet,NodeFilter.SHOW_TEXT); while(walker.nextNode()) {const node=walker.currentNode; if(node.textContent.trim() && !node.parentElement.closest('svg')) result.push(node.textContent);}}
    return result;
  }));
  const pending = page.waitForEvent('download', {timeout:180000}); await button(buttonName).click();
  const download = await pending; const file = path.join(directory, name+'-'+download.suggestedFilename()); await download.saveAs(file);
  const bytes = fs.readFileSync(file); const entries = unzipSync(bytes);
  const decks = expectedFiles === 1 ? [[download.suggestedFilename(),bytes]] : Object.entries(entries);
  assert.equal(decks.length,expectedFiles);
  for (const [deckIndex,[filename,content]] of decks.entries()) {
    assert.ok(filename.endsWith('.pptx'));
    const deck = unzipSync(content); const slides = Object.keys(deck).filter(key=>/^ppt\/slides\/slide\d+\.xml$/.test(key));
    assert.ok(slides.length>0); if (expectedFiles===1) assert.equal(slides.length,expectedPages);
    const presentation = Buffer.from(deck['ppt/presentation.xml']).toString(); assert.ok(presentation.includes('cx="7560000"') && presentation.includes('cy="10692000"'));
    const xml = slides.map(key => Buffer.from(deck[key]).toString());
    const text = xml.map(value => value.split('<a:t>').slice(1).map(part=>part.split('</a:t>')[0]).join('')).join('');
    const normalize = value => value.replaceAll('&amp;','&').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&quot;','"').replaceAll('&apos;',"'").replace(/\s+/g,'').toUpperCase();
    const exported = normalize(text);
    for(const expected of expectedDocuments[deckIndex]) assert.ok(exported.includes(normalize(expected)), 'Missing editable text: '+expected);
    if(name==='default-stationery') assert.ok(xml.some(value=>value.includes('<a:custGeom>')), 'Default stationery must use native background shapes');
    assert.ok(xml.every(value => value.includes('<p:txBody>')), 'Every slide must contain native editable text');
    if (/INVOICE|UNDERTAKING/.test(filename)) assert.ok(xml.some(value => value.includes('Editable border')), 'Invoice borders must be native shapes');
    assert.ok(xml.every(value => value.includes('Times New Roman')));
    assert.ok(xml.every(value => [...value.matchAll(/<a:alpha val="([^"]+)"/g)].every(match => Number(match[1]) >= 0 && Number(match[1]) <= 100000)), 'PowerPoint opacity values must be valid');
    const pics = xml.flatMap(value => [...value.matchAll(/<p:pic>[\s\S]*?<a:ext cx="(\d+)" cy="(\d+)"[\s\S]*?<\/p:pic>/g)]);
    assert.ok(pics.every(match => Number(match[1])*Number(match[2]) < 7560000*10692000*.25), 'No full-page screenshot may replace editable document content');
    if(filename.includes('INVOICE')) assert.ok(text.includes('DESCRIPTION OF GOODS'));
    if(filename.includes('LETTER_OF_UNDERTAKING')) assert.ok(text.includes('CHASSIS NUMBER:'));
    fs.writeFileSync(path.join(directory,filename),content);
  }
  log(name+' PPTX downloads contain editable A4 text and native borders, with artwork-only images');
}

try {
  await page.goto(process.env.APP_TEST_URL || 'http://localhost:3100', { waitUntil: 'domcontentloaded' });
  if (await page.getByRole('heading',{name:'Create the owner account'}).count()) { await field('User ID').fill('qa-owner'); await field('Password').fill('QA-secure-password-2026'); await field('Confirm password').fill('QA-secure-password-2026'); await button('Create account & sign in').click(); }
  else if (await page.getByRole('heading',{name:'Sign in'}).count()) { await field('User ID').fill('qa-owner'); await field('Password').fill('QA-secure-password-2026'); await button('Sign in').click(); }
  await page.locator('h1').filter({ hasText: /^Invoices$/ }).waitFor();
  const catalogKey = 'autoexport_master_item_catalog_v1';
  const starterItems = await databaseValue(catalogKey);
  if (!starterItems.some(item => item.itemType === 'motorcycle') || !starterItems.some(item => item.itemType === 'spare')) {
    const missingFixtures = ['motorcycle', 'spare']
      .filter(type => !starterItems.some(item => item.itemType === type))
      .map(type => INITIAL_CATALOG.find(item => item.itemType === type));
    const response = await context.request.put(new URL('/api/state/' + catalogKey, page.url()).href, { data: { value: [...starterItems, ...missingFixtures] } });
    assert.ok(response.ok(), 'Load catalog fixtures');
    await page.reload();
    await page.getByRole('heading', { name: 'Invoices', exact: true }).waitFor();
  }
  await nav('General'); await page.getByRole('tab', { name: 'Printing', exact: true }).click(); assert.equal(await field('Invoice font size (pt)').inputValue(), '7');
  const fixtures = await page.evaluate(() => {
    return ['header','footer'].map(kind => { const canvas = document.createElement('canvas'); canvas.width = 2291; canvas.height = kind === 'header' ? 472 : 118; const ctx = canvas.getContext('2d'); ctx.fillStyle = kind === 'header' ? '#d0eafa' : '#3159a6'; ctx.fillRect(0,0,canvas.width,canvas.height); ctx.fillStyle = kind === 'header' ? '#174f83' : '#ffffff'; ctx.font = 'bold 80px Times New Roman'; ctx.fillText(`QA ${kind.toUpperCase()}`, 90, kind === 'header' ? 260 : 85); return canvas.toDataURL('image/png'); });
  });
  for (const [index, kind] of ['header','footer'].entries()) { const file = path.join(directory, `${kind}.png`); fs.writeFileSync(file, Buffer.from(fixtures[index].split(',')[1], 'base64')); await field(`Upload ${kind} image`).setInputFiles(file); await page.locator(`.letterhead-upload-preview.${kind} img`).waitFor(); }
  await button('Save settings').click(); await page.waitForTimeout(650);
  const settings = await databaseValue('autoexport_settings_v1');
  assert.equal(settings.headerImage.width,2291); assert.equal(settings.footerImage.height,118); log('7 pt default and both letterhead image uploads saved');
  await nav('Consignees'); assert.equal(await page.locator('.data-table th').filter({hasText: /^Contact$/}).count(),0); await button('Add consignee').click(); assert.equal(await field('Phone').count(),0); assert.equal(await field('Email').count(),0); await button('Close').click(); log('Consignee form and directory omit phone and email');
  await nav('Items'); await button('Add item').click(); await field('Item type').selectOption('car'); await field('Item / model name').fill('USED QA CAR'); await field('Make / manufacturer').fill('QA MOTORS'); await field('HSN code').fill('8703'); await field('CC').fill('2500'); await field('Engine type').selectOption('DIESEL ENGINE'); await field('Default unit rate').fill('1250.50'); await button('Save item').click(); await page.waitForFunction(async () => { const response = await fetch('/api/state/autoexport_master_item_catalog_v1'); return response.ok && (await response.json()).value.some(item => item.name === 'USED QA CAR'); });
  await nav('Consignees');
  const parties = await databaseValue('autoexport_consignees_v1');
  await page.getByRole('button', { name: 'Edit ' + parties[0].name, exact: true }).click();
  await field('Bank / buyer name').fill('QA DOCUMENT BANK');
  await field('Bank / buyer address').fill('QA BANK ADDRESS');
  await button('Save consignee').click();
  await nav('Invoices'); await button('Create invoice').click(); const savedConsignees = await databaseValue('autoexport_consignees_v1'); await page.getByLabel('Search saved consignees').fill(savedConsignees[0].name); await page.locator('.consignee-search-results button').first().click(); await page.locator('.modal-card button[type=submit]').click();
  const catalog = await databaseValue('autoexport_master_item_catalog_v1');
  const bike = catalog.find(item => item.itemType === 'motorcycle'); const car = { name: 'USED QA CAR' }; const spare = catalog.find(item => item.itemType === 'spare');
  assert.ok(bike && spare, 'Catalog has both a vehicle and a spare fixture');
  for (const item of [bike, car, spare]) {
    const dropdown = page.getByRole('combobox', { name: 'Saved item' });
    await dropdown.fill(item.name);
    await page.getByRole('listbox', { name: 'Matching items' }).getByRole('option').filter({ hasText: item.name }).first().click();
    await button('Add item').click();
  }
  for (const [index,item] of [bike,car].entries()) { const row = page.locator('.data-table tbody tr').filter({ hasText:item.name }); await row.getByRole('button',{ name:/Edit line/ }).click(); await field('Chassis number').fill(index ? 'MA1QA123456789012' : 'ME3QA123456789012'); await field('Engine number').fill(`QA-ENGINE-${index+1}`); if (!index) await field('Model').fill('QA MOTORCYCLE'); await field('Manufacturing month / year').fill('10-2026'); await page.getByLabel('I checked chassis and engine numbers against the RC.').check(); await button('Save line item').click(); }
  await page.getByLabel('Quantity line 3', { exact: true }).fill('2');
  await page.getByLabel('Quantity line 3', { exact: true }).blur();
  await button('Reorder line 3').press('ArrowUp');
  await button('Reorder line 2').press('ArrowUp');
  await button('Add section heading').click();
  await field('Heading').fill('ABC BODY PARTS');
  await field('Place heading').selectOption({ label: 'Before line 1 - ' + spare.name });
  await button('Save heading').click();
  await page.getByLabel(/^Total freight \(/).fill('400');
  await button('Allocate freight').click();
  assert.equal(await page.getByLabel('Freight line 1', { exact: true }).count(), 0);
  await page.getByLabel('Rate line 2', { exact: true }).fill('1842');
  await page.getByLabel('Rate line 2', { exact: true }).blur();
  await button('Invoice details').click(); await field('Proforma date (DD-MM-YYYY)').fill('12-11-2026');
  await page.getByLabel('GST',{ exact:true }).uncheck(); await button('Create field').click(); await field('Field name').fill('EXPORT REFERENCE'); await field('Field value').fill('QA-REFERENCE-42'); await button('Save invoice details').click();
  const original = (await data())[0]; assert.equal(original.stage,'PROFORMA');
  assert.equal(original.allocatedFreightTotal, 400);
  const allocatedSummary = calculateCaseSummary(original);
  assert.equal(allocatedSummary.totalFreight, 400);
  assert.equal(original.items[1].unitRate, 1842);
  for (const item of original.items) {
    assert.ok(Math.abs(item.freight - 400 * item.units * item.unitRate / allocatedSummary.fobAmount) < 0.011);
  }

  await preview(); assert.equal(await page.locator('.document-preview .reference-invoice:not(.invoice-measure) > .invoice-sheet .reference-invoice-title').textContent(),'PROFORMA INVOICE');
  assert.ok(!(await page.locator('.document-preview .reference-invoice:not(.invoice-measure) > .invoice-sheet .reference-routing').textContent()).includes('GST')); assert.ok((await page.locator('.document-preview .reference-invoice:not(.invoice-measure) > .invoice-sheet .reference-routing').textContent()).includes('QA-REFERENCE-42'));
  assert.equal(await page.locator('[data-artifact-id]').count(),2); await checkPages(); log('Plain proforma title, per-field visibility, custom field, and two vehicle contracts generated');
  const printed = page.locator('.document-preview .reference-invoice:not(.invoice-measure) > .invoice-sheet');
  const sectionHeading = printed.locator('.invoice-section-heading td');
  assert.equal(await sectionHeading.textContent(), 'ABC BODY PARTS');
  assert.equal(await sectionHeading.getAttribute('colspan'), '6');
  assert.equal(await sectionHeading.evaluate(cell => getComputedStyle(cell).textAlign), 'center');
  assert.deepEqual(await printed.locator('.reference-vehicle-row .reference-description > strong').allTextContents(), ['USED QA MOTORCYCLE', 'USED QA CAR']);
  assert.equal(await printed.locator('.reference-spare-row .reference-weights').count(), 0);
  assert.equal(await printed.locator('.reference-spare-row .reference-description > strong').count(), 0);
  assert.ok(!(await printed.locator('.reference-total-line').textContent()).includes('BOX'));
  assert.ok((await printed.locator('.reference-total-line').textContent()).includes('2 SPARE PARTS'));
  const vehicleTotals = calculateCaseSummary({ ...original, items: original.items.filter(item => item.itemType !== 'spare') });
  assert.deepEqual(await printed.locator('.reference-total-weights span').allTextContents(), [
    formatWeight(vehicleTotals.totalNetWeight) + ' KGS', formatWeight(vehicleTotals.totalGrossWeight) + ' KGS',
  ]);
  const printedOrder = await printed.locator('[data-invoice-line]').evaluateAll(rows => rows.map(row => row.dataset.invoiceLine));
  assert.deepEqual(printedOrder, original.items.map(item => item.id));
  assert.equal(original.items[0].itemType, 'spare');
  assert.deepEqual(await printed.locator('.reference-quantity > strong').allTextContents(), ['2 UNITS', '1 UNIT', '1 UNIT']);
  assert.ok((await printed.locator('.reference-description').allTextContents()).some(text => text.includes('MANUFACTURING MONTH & YEAR: OCT-2026')));
  const descriptions = await page.locator('.document-preview .reference-description').allTextContents(); assert.ok(descriptions.some(text => text.includes('CC: 2500 CC DIESEL ENGINE'))); assert.ok(descriptions.every(text => !text.includes('ENGINE TYPE:'))); log('Separate capacity and engine type print on one line');
  const lutCapacities = await page.locator('.lut-vehicle-facts > div:nth-child(2) strong').allTextContents();
  assert.ok(lutCapacities.includes('2500 CC'));
  assert.ok(lutCapacities.every(capacity => /^(?:\d+(?:\.\d+)? CC|\u2014)$/.test(capacity)));
  log('LUT shows engine capacity in CC without fuel type');
  await downloadPowerPoint('Download this PPTX', 1, 'proforma-invoice');
  await downloadPowerPoint('Download all PPTX (2)', 2, 'proforma-set');
  await button('Letters of undertaking (2)').click();
  const lut = page.locator('.document-preview[data-artifact-id="lut"]');
  const lutPages = lut.locator('article.invoice-sheet');
  const lutPageCount = await lutPages.count();
  assert.equal(lutPageCount, 2);
  const footerAlignment = await lutPages.evaluateAll(pages => pages.map(sheet => {
    const header = sheet.querySelector('.uploaded-document-header').getBoundingClientRect();
    const banner = sheet.querySelector('.uploaded-document-footer').getBoundingClientRect();
    const image = sheet.querySelector('.uploaded-document-footer img').getBoundingClientRect();
    return [banner.left - header.left, banner.right - header.right, image.bottom - banner.bottom];
  }));
  assert.ok(footerAlignment.every(page => page.every(offset => Math.abs(offset) < 0.5)), JSON.stringify(footerAlignment));
  const references = lutPages.locator('.lut-declaration strong');
  assert.deepEqual(await references.allTextContents(), Array(2).fill('No. 1804/17 - WEDNESDAY, APRIL 03, 2013'));
  assert.ok(await references.evaluateAll(nodes => nodes.every(node => Number(getComputedStyle(node).fontWeight) >= 700)));
  const pdfPending = page.waitForEvent('download', { timeout: 180000 });
  await button('Download this PDF').click();
  const combinedLut = await pdfPending;
  assert.equal(combinedLut.suggestedFilename(), '007-26-27_LETTERS_OF_UNDERTAKING.pdf');
  const pdfPath = path.join(directory, combinedLut.suggestedFilename());
  await combinedLut.saveAs(pdfPath);
  const pdfPageCount = bytes => (Buffer.from(bytes).toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length;
  assert.equal(pdfPageCount(fs.readFileSync(pdfPath)), lutPageCount);
  const proformaZip = await downloadStage(2, 'proforma');
  const contracts = Object.keys(proformaZip).filter(name => name.includes('LETTERS_OF_UNDERTAKING'));
  assert.deepEqual(contracts, [combinedLut.suggestedFilename()]);
  assert.equal(pdfPageCount(proformaZip[contracts[0]]), lutPageCount);
  log('Bold gazette reference and one PDF with all LUT pages verified');
  await button('Invoice details').click(); await field('Show invoice-details section').uncheck(); await button('Save invoice details').click(); await preview(); assert.equal(await page.locator('.document-preview .reference-invoice:not(.invoice-measure) > .invoice-sheet .reference-invoice-details').count(),0);
  await button('Invoice details').click(); await field('Show invoice-details section').check(); await button('Save invoice details').click(); log('Whole invoice-details section can be hidden and restored');
  await button('Create customs documents').click(); await field('Invoice date (DD-MM-YYYY)').fill('18-11-2026'); await field('LC number / code').fill('QA-LC-123'); await field('LC date (DD-MM-YYYY)').fill('15-11-2026'); await page.getByText('Update packing details', { exact: true }).click(); await field('Net weight on line 1').fill('10'); await field('Gross weight on line 1').fill('12'); await field('Boxes on line 1').fill('3'); await page.getByLabel('The proforma is approved and the LC has been received.').check(); await button('Create customs set').click();
  await page.locator('.document-download-actions .primary-button:enabled').first().waitFor(); await page.waitForTimeout(650); let saved = await data(); assert.equal(saved.filter(c=>c.sourceInvoiceId === original.id).length,1); const customs = saved.find(c=>c.stage==='CUSTOMS' && c.sourceInvoiceId === original.id); assert.ok(customs); assert.deepEqual(customs.shippingDetails,{vesselName:'',containerNo:'',blNo:''}); assert.equal(saved.find(c=>c.id===original.id).stage,'PROFORMA');
  assert.equal(await page.locator('.document-preview .reference-invoice:not(.invoice-measure) > .invoice-sheet .reference-invoice-title').textContent(),'COMMERCIAL INVOICE & PACKAGING LIST'); assert.ok((await page.locator('.document-preview .reference-invoice:not(.invoice-measure) > .invoice-sheet .reference-routing').textContent()).includes('QA-LC-123')); assert.equal(await page.locator('[data-artifact-id]').count(),1); await checkPages(); await downloadStage(1,'customs'); log('Approved proforma copied to customs with LC and blank shipping fields');
  const customsPrint = page.locator('.document-preview .reference-invoice:not(.invoice-measure) > .invoice-sheet');
  assert.deepEqual(await customsPrint.locator('.reference-vehicle-row .reference-description > strong').allTextContents(), ['QA MOTORCYCLE', 'QA CAR']);
  assert.equal(await customsPrint.locator('.reference-spare-row .reference-weights').count(), 1);
  const spareLine = customs.items.find(item => item.itemType === 'spare');
  assert.equal(spareLine.netWeight, 10);
  assert.equal(spareLine.grossWeight, 12);
  assert.equal(spareLine.boxCount, 3);
  const expectedBoxes = spareLine.boxCount + (spareLine.boxCount === 1 ? ' BOX' : ' BOXES');
  const expectedRates = [
    'PER PCS ' + formatCurrency(spareLine.unitRate, customs.currencySymbol),
    'PER KG ' + customs.currencySymbol + calculatePerKgRate(spareLine).toFixed(6),
  ];
  assert.equal(await customsPrint.locator('.reference-spare-row .reference-quantity > strong').textContent(), expectedBoxes);
  assert.deepEqual(await customsPrint.locator('.reference-spare-rate > div').allTextContents(), expectedRates);
  assert.ok(await customsPrint.locator('.reference-spare-rate > div').last().evaluate(line =>
    getComputedStyle(line).whiteSpace === 'nowrap' && line.scrollWidth <= line.clientWidth + 1));
  assert.deepEqual(await customsPrint.locator('.reference-total-weights span').allTextContents(), [
    formatWeight(calculateCaseSummary(customs).totalNetWeight) + ' KGS',
    formatWeight(calculateCaseSummary(customs).totalGrossWeight) + ' KGS',
  ]);
  await button('Packing List').click();
  await button('Edit Packing List').click();
  await field('Packages on line 1').fill('3');
  await field('Total gross weight (KG) on line 1').fill('42.75');
  await field('Total net weight (KG) on line 1').fill('40.25');
  await button('Save Packing List').click();
  const packingPrint = page.locator('[data-artifact-id="packing"] article .packing-document-table');
  await packingPrint.waitFor();
  assert.deepEqual(await packingPrint.locator('thead th').allTextContents(), [
    'NO', 'CTN NO', 'DESCRIPTION', 'PKGS', 'TOTAL / QTY', 'UOM', 'G/WEIGHT (KG)', 'NETT / WEIGHT (KG)',
  ]);
  assert.deepEqual(await packingPrint.locator('tbody tr').first().locator('td').allTextContents(),
    ['1', '1-1 TO 1-3', spare.name, '3', '2', 'UN', '42.750', '40.250']);
  assert.equal(await packingPrint.locator('tbody tr').nth(1).locator('td').nth(1).textContent(), '');
  assert.equal(await packingPrint.locator('tbody tr').nth(2).locator('td').nth(1).textContent(), '');
  const packingDownload = page.waitForEvent('download');
  await button('Download this PDF').click();
  const packingFile = await packingDownload;
  assert.match(packingFile.suggestedFilename(), /_PACKING_LIST.pdf$/);
  const packingFilePath = path.join(directory, packingFile.suggestedFilename());
  await packingFile.saveAs(packingFilePath);
  assert.equal(pdfPageCount(fs.readFileSync(packingFilePath)), 1);
  await button('Commercial invoice & packaging list').click();
  await page.getByRole('button',{name:'Proforma',exact:true}).click(); assert.equal(await page.getByRole('combobox', { name: 'Saved item' }).count(),0); assert.equal(await page.getByRole('button',{name:/Edit line/}).count(),0); assert.ok((await page.locator('.info-panel').first().textContent()).includes('Issued document set')); log('Proforma items lock after Customs documents are created'); await page.getByRole('button',{name:'Customs',exact:true}).click();
  await button('Edit packing details').click();
  await field('Net weight on line 1').fill('10.5');
  await field('Gross weight on line 1').fill('12.5');
  await field('Boxes on line 1').fill('5');
  await button('Save packing details').click();
  await preview();
  await customsPrint.locator('.reference-spare-row .reference-quantity > strong').filter({ hasText: '5 BOXES' }).waitFor();
  assert.deepEqual(await customsPrint.locator('.reference-spare-rate > div').allTextContents(), [
    expectedRates[0], 'PER KG ' + customs.currencySymbol + calculatePerKgRate({ ...spareLine, netWeight: 10.5 }).toFixed(6),
  ]);
  await button('Create final documents').click(); await field('Invoice date (DD-MM-YYYY)').fill('22-11-2026'); await field('Vessel name').fill('MV QA VESSEL'); await field('Container number').fill('MSCU1234567'); await field('BL number').fill('QA-BL-999'); assert.equal(await field('BL date (DD-MM-YYYY)').count(), 0); assert.equal(await field('Shipment date (DD-MM-YYYY)').count(), 0); assert.equal(await field('Voyage number').count(), 0); assert.equal(await field('Seal number').count(), 0); await page.getByText('Update packing details', { exact: true }).click(); await field('Net weight on line 1').fill('11'); await field('Gross weight on line 1').fill('13'); await field('Boxes on line 1').fill('4'); await page.getByLabel('Customs clearance is approved and the goods have been shipped.').check(); await button('Create final set').click();
  await page.locator('.document-download-actions .primary-button:enabled').first().waitFor(); await page.waitForTimeout(650); saved=await data(); const final = saved.find(c=>c.stage==='FINAL' && c.sourceInvoiceId===customs.id); assert.ok(final); assert.equal(final.shippingDetails.blNo,'QA-BL-999'); assert.equal(final.allocatedFreightTotal, 400); assert.deepEqual(final.items.map(item => item.freight), original.items.map(item => item.freight)); assert.equal(saved.find(c=>c.id===customs.id).shippingDetails.blNo,''); assert.equal(saved.find(c=>c.id===original.id).proformaDate,'12-11-2026');
  const finalVehicleNames = await page.locator('.document-preview article.invoice-sheet .reference-vehicle-row .reference-description > strong').allTextContents();
  assert.deepEqual(finalVehicleNames, ['USED QA MOTORCYCLE', 'USED QA CAR']);
  const finalPrint = page.locator('.document-preview article.invoice-sheet');
  assert.equal(await finalPrint.locator('.reference-spare-row .reference-quantity > strong').textContent(), '4 BOXES');
  assert.equal(final.items[0].netWeight, 11);
  assert.equal(final.items[0].grossWeight, 13);
  assert.equal(saved.find(c => c.id === customs.id).items[0].boxCount, 5);
  assert.deepEqual(saved.find(c => c.id === original.id).items, original.items);
  assert.equal(calculateCaseSummary(final).cnfTotal, calculateCaseSummary(original).cnfTotal);
  assert.deepEqual(await finalPrint.locator('.reference-spare-rate > div').allTextContents(), [
    expectedRates[0], 'PER KG ' + final.currencySymbol + calculatePerKgRate(final.items[0]).toFixed(6),
  ]);
  assert.ok(await finalPrint.locator('.reference-spare-rate > div').last().evaluate(line =>
    getComputedStyle(line).whiteSpace === 'nowrap' && line.scrollWidth <= line.clientWidth + 1));
  assert.equal(await page.locator('.document-preview article.invoice-sheet .reference-spare-row .reference-description > p').first().textContent(), spare.name);
  assert.equal(final.parties.buyer.name, 'QA DOCUMENT BANK');
  const nocBundle = page.locator('[data-artifact-id="noc"]');
  assert.equal(await nocBundle.count(), 1);
  const nocDocuments = nocBundle.locator('.certificate-bundle > .supporting-document');
  assert.equal(await nocDocuments.count(), 2);
  for (const noc of await nocDocuments.all()) {
    const sheets = noc.locator('article.invoice-sheet');
    const addressee = sheets.locator('.noc-addressee');
    assert.equal(await addressee.locator('strong').textContent(), final.parties.consignee.name);
    assert.equal(await addressee.locator('p').last().textContent(), final.parties.consignee.address);
    assert.equal(await sheets.locator('.noc-vehicle li').last().textContent(), 'Buyer: ' + final.parties.consignee.name);
    assert.ok((await sheets.allTextContents()).join(' ').includes(final.parties.consignee.name));
    assert.ok(!(await sheets.allTextContents()).join(' ').includes('QA DOCUMENT BANK'));
    assert.equal(await sheets.locator('.noc-closing').textContent(), 'Yours faithfully,For ' + final.parties.exporter.name);
  }
  log('NOC addressee and buyer use the consignee even when the commercial invoice has a separate bank buyer');
  await button('NOC certificates (2)').click();
  const nocPageCount = await nocBundle.locator('article.invoice-sheet').count();
  assert.equal(nocPageCount, 2);
  for (const [index, sheet] of (await nocBundle.locator('article.invoice-sheet').all()).entries()) {
    assert.ok((await sheet.textContent()).includes(final.items.filter(item => item.itemType !== 'spare')[index].chassisNo));
  }
  const nocDownload = page.waitForEvent('download');
  await button('Download this PDF').click();
  const nocFile = await nocDownload;
  const nocPath = path.join(directory, nocFile.suggestedFilename());
  await nocFile.saveAs(nocPath);
  assert.equal(pdfPageCount(fs.readFileSync(nocPath)), nocPageCount);
  await downloadPowerPoint('Download this PPTX', 1, 'combined-noc');
  await button('Beneficiary certificate').click();
  const certificate = await page.locator('.document-preview').textContent();
  assert.ok(certificate.includes('QA-LC-123') && certificate.includes('MV QA VESSEL') && certificate.includes('22-11-2026'));
  await checkPages();
  const finalPack = await downloadStage(3, 'final');
  const combinedNocs = Object.entries(finalPack).filter(([filename]) => filename.endsWith('_NOC.pdf'));
  assert.equal(combinedNocs.length, 1);
  assert.equal(pdfPageCount(combinedNocs[0][1]), nocPageCount);
  log('One NOC per vehicle page in the combined PDF and final document pack');
  await downloadPowerPoint('Download all PPTX (3)', 3, 'final-set');
  await page.screenshot({ path:path.join(directory,'final-workflow.png') });
  await page.reload(); await nav('Invoices'); await page.locator('.invoice-link').first().click(); await button('Invoice details').click(); assert.equal(await page.locator('.custom-detail-field input[type=text]').first().inputValue(),'EXPORT REFERENCE'); log('Workflow and custom print fields survive reload');
  await nav('Invoices'); assert.equal(await page.locator('.invoice-link').filter({ hasText:'EXP-' }).count(),0); await page.locator('.invoice-link').filter({ hasText:'006-26-27' }).first().click(); await preview();
  assert.ok(await page.locator('.document-preview .reference-invoice:not(.invoice-measure) > .invoice-sheet').count() > 1); await checkPages(); const longPack = await downloadStage(2, 'multipage');
  const longLut = Object.entries(longPack).find(([filename]) => filename.includes('LETTERS_OF_UNDERTAKING'));
  assert.ok(longLut);
  assert.equal(pdfPageCount(longLut[1]), await page.locator('[data-artifact-id="lut"] article.invoice-sheet').count());
  log('Long invoices repeat stationery on every printed page and bundle all LUT pages');
  await downloadPowerPoint('Download this PPTX', 1, 'multipage-invoice');
  for (const viewport of [{width:390,height:844}, {width:768,height:1024}, {width:1440,height:1050}]) {
    await page.setViewportSize(viewport);
    const layout = await page.locator('.document-download-actions').evaluate(root => ({width: root.getBoundingClientRect().width, buttons: [...root.querySelectorAll('button')].map(b => { return {width:b.offsetWidth, height:b.offsetHeight, pack:b.classList.contains('document-pack-button')}; })}));
    assert.equal(layout.buttons.length,6); const secondary = layout.buttons.filter(button=>!button.pack); assert.ok(Math.max(...secondary.map(b=>b.width)) - Math.min(...secondary.map(b=>b.width)) < 1); assert.ok(layout.buttons.every(b=>b.height>=44));
  }
  log('Download controls have consistent secondary widths, a prominent document pack, and usable touch heights across viewports');
  assert.ok(exportPayloads.length >= 8); assert.ok(exportPayloads.every(payload => Object.keys(payload.images).length === 2 && !payload.html.includes('src="data:image/'))); log('Each PDF export sends only two unique stationery images, including multi-page files');
  await nav('General'); await page.getByRole('tab', { name: 'Printing', exact: true }).click();
  for (const kind of ['header','footer']) await page.locator('.letterhead-upload').filter({has:page.locator('h3').filter({hasText:new RegExp('^'+kind+' image$')})}).getByRole('button',{name:'Remove',exact:true}).click();
  await button('Save settings').click(); await nav('Invoices'); await page.locator('.invoice-link').filter({hasText:'006-26-27'}).first().click(); await preview();
  await downloadPowerPoint('Download this PPTX',1,'default-stationery'); log('Default letterhead text and blue backgrounds remain editable');
  for (const viewport of [{width:390,height:844,name:'mobile'}, {width:768,height:1024,name:'tablet'}, {width:1440,height:1050,name:'desktop'}]) { await page.setViewportSize(viewport); await page.goto(new URL('/', page.url()).href); await page.locator('h1').filter({hasText:/^Invoices$/}).waitFor(); const overflow = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth); assert.ok(overflow <= 1, `${viewport.name} overflowed by ${overflow}px`); if (viewport.name === 'mobile') { await page.locator('.mobile-menu').click(); await page.waitForTimeout(250); const drawer = await page.locator('.sidebar').boundingBox(); assert.ok(drawer && drawer.x >= -1 && drawer.width <= viewport.width); await page.locator('.sidebar-collapse').click(); await button('Create invoice').click(); const modal = await page.locator('.modal-card').boundingBox(); assert.ok(modal && modal.width <= viewport.width); await page.getByRole('button',{name:'Close'}).click(); } await page.screenshot({path:path.join(directory,`responsive-${viewport.name}.png`),fullPage:true}); }
  log('Mobile, tablet, and desktop layouts fit without page overflow');
  assert.deepEqual(exceptions,[]); log('No browser runtime errors'); console.log('ARTIFACTS '+directory);
} catch (error) { console.log('BROWSER STATE', await page.locator('.document-studio').innerText().catch(() => 'Outside document studio')); console.log('ARTIFACTS '+directory); await page.screenshot({ path:path.join(directory,'failure.png') }); throw error; }
finally { await context.close(); await browser.close(); }
