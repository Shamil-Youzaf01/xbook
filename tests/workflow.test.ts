import { refreshCatalogCodes } from '../src/utils/catalogCodes';
import { INITIAL_CATALOG } from '../src/data/defaultCatalog';
import { parseCatalogCsv } from '../src/utils/catalogCsv';
import test from 'node:test';
import { calculateCaseSummary, calculateItemWeights } from '../src/utils/calculations';
import { invoiceRegisterEntries } from '../src/utils/invoiceRegister';
import assert from 'node:assert/strict';
import { createInvoice, DEFAULT_COMPANY, DEFAULT_SETTINGS, normalizeSettings, nextInvoiceNumbers } from '../src/data/appDefaults';
import { INITIAL_DEFAULT_CASE } from '../src/data/defaultCase';
import { createStageSnapshot } from '../src/utils/stageWorkflow';
import { invoiceDetailRows } from '../src/utils/invoiceDetails';
import { documentFilename } from '../src/utils/documentExport';
import { isVehicleItem, type ExportItem } from '../src/types/exportTypes';
import { parseDocumentDate, validateLineItems } from '../src/utils/invoiceValidation';
import { splitEngineDetails, formatEngineDetails } from '../src/utils/engineDetails';

test('engine details split legacy values and print separate fields without duplicate units or fuel', () => {
  assert.deepEqual(splitEngineDetails('2500 CC DIESEL ENGINE'), { cc: '2500', engineType: 'DIESEL ENGINE' });
  assert.equal(formatEngineDetails('2500', 'DIESEL ENGINE'), '2500 CC DIESEL ENGINE');
  assert.equal(formatEngineDetails('2500 CC DIESEL ENGINE', 'DIESEL ENGINE'), '2500 CC DIESEL ENGINE');
  assert.equal(formatEngineDetails('2500 CC PETROL ENGINE', 'DIESEL ENGINE'), '2500 CC DIESEL ENGINE');
  assert.equal(formatEngineDetails('349.32 CC PETROL ENGINE'), '349.32 CC PETROL ENGINE');
  assert.equal(formatEngineDetails('2500 CC'), '2500 CC');
  assert.equal(formatEngineDetails('', 'ELECTRIC MOTOR'), 'ELECTRIC MOTOR');
  assert.equal(formatEngineDetails(), '');
});

function proforma() { return { ...structuredClone(INITIAL_DEFAULT_CASE), id: 'proforma-original', stage: 'PROFORMA' as const, lcDetails: { lcNo: '', lcDate: '' } }; }
const lc = { lcNo: 'LC-2026-001', lcDate: '05-11-2026' };

test('weights use unit quantities for vehicles and spares independently of box counts', () => {
  const invoice = proforma();
  const vehicle = { ...invoice.items.find(isVehicleItem)!, units: 2, netWeight: 187, grossWeight: 190, amount: 3960 };
  const spare = { id: 'boxed', itemType: 'spare' as const, description: 'Parts', hsnCode: '87141090', units: 15, boxCount: 4, netWeight: 4.5, grossWeight: 5.1, unitRate: 10, freight: 7, amount: 150 };
  assert.deepEqual(calculateItemWeights(vehicle), { netWeight: 374, grossWeight: 380 });
  assert.deepEqual(calculateItemWeights(spare), { netWeight: 67.5, grossWeight: 76.5 });
  invoice.items = [vehicle, spare];
  const summary = calculateCaseSummary(invoice);
  assert.equal(summary.totalNetWeight, 441.5);
  assert.equal(summary.totalGrossWeight, 456.5);
  assert.equal(summary.fobAmount, 4110);
  assert.deepEqual(calculateItemWeights({ ...spare, units: 30, boxCount: 1 }), { netWeight: 135, grossWeight: 153 });
});
const shipped = { vesselName: 'MV Test', containerNo: 'MSCU1234567', blNo: 'BL-100' };

test('customs can be created before missing packing details are completed', () => {
  const original = proforma();
  const spare: ExportItem = {
    id: 'packing-pending', itemType: 'spare', description: 'Spare part', hsnCode: '',
    units: 2, netWeight: 0, grossWeight: 0, boxCount: 0, unitRate: 10, freight: 0, amount: 20,
    missingFields: ['netWeight', 'grossWeight', 'boxCount'],
  };
  original.items.push(spare);
  const changes = { commercialInvoiceDate: '06-11-2026', lcDetails: lc, shippingDetails: shipped };
  const customs = createStageSnapshot(original, changes, { [spare.id]: { netWeight: 2 } });
  assert.equal(customs.stage, 'CUSTOMS');
  assert.deepEqual(customs.items.at(-1)?.missingFields, ['grossWeight', 'boxCount']);
  const finalChanges = { ...changes, commercialInvoiceDate: '11-11-2026' };
  assert.throws(() => createStageSnapshot(customs, finalChanges), /gross weight, box count/);
  assert.equal(createStageSnapshot(customs, finalChanges, { [spare.id]: { grossWeight: 3, boxCount: 1 } }).stage, 'FINAL');
  spare.missingFields?.push('unitRate');
  assert.throws(() => createStageSnapshot(original, changes), /unit rate/);
});

test('packing edits apply only to the newly created document', () => {
  const original = proforma();
  const item = original.items[0];
  const customs = createStageSnapshot(original, { commercialInvoiceDate: '06-11-2026', lcDetails: lc, shippingDetails: shipped }, {
    [item.id]: { netWeight: 10, grossWeight: 12 },
  });
  const final = createStageSnapshot(customs, { commercialInvoiceDate: '11-11-2026', lcDetails: lc, shippingDetails: shipped }, {
    [item.id]: { netWeight: 11, grossWeight: 13 },
  });
  assert.equal(customs.items[0].netWeight, 10);
  assert.deepEqual(final.items[0], { ...customs.items[0], netWeight: 11, grossWeight: 13 });
  assert.equal(original.items[0], item);
});

test('register shows restored later stages without proformas and groups linked stages', () => {
  const customs = { ...proforma(), id: 'legacy-customs', stage: 'CUSTOMS' as const };
  const final = { ...proforma(), id: 'legacy-final', stage: 'FINAL' as const };
  assert.deepEqual(invoiceRegisterEntries([customs, final]), [customs, final]);
  const original = proforma();
  const linked = { ...customs, workflowId: original.id };
  assert.deepEqual(invoiceRegisterEntries([linked, original]), [original]);
  assert.deepEqual(invoiceRegisterEntries([original, linked]), [original]);
});

test('customs is a separate snapshot with LC and blank shipping, preserving the proforma', () => {
  const original = proforma(); const before = structuredClone(original);
  const customs = createStageSnapshot(original, { commercialInvoiceDate: '06-11-2026', lcDetails: lc, shippingDetails: shipped });
  assert.deepEqual(original, before); assert.notEqual(customs.id, original.id);
  assert.equal(customs.workflowId, original.id); assert.equal(customs.sourceInvoiceId, original.id);
  assert.equal(customs.stage, 'CUSTOMS'); assert.deepEqual(customs.lcDetails, lc);
  assert.deepEqual(customs.shippingDetails, { vesselName: '', containerNo: '', blNo: '' });
  customs.items[0].unitRate = 123; assert.notEqual(original.items[0].unitRate, 123);
  customs.lcDetails!.lcNo = 'EDITED'; assert.equal(lc.lcNo, 'LC-2026-001');
});
test('final snapshot retains customs and LC data and requires completed shipping', () => {
  const customs = createStageSnapshot(proforma(), { commercialInvoiceDate: '06-11-2026', lcDetails: lc, shippingDetails: shipped });
  const before = structuredClone(customs);
  assert.throws(() => createStageSnapshot(customs, { commercialInvoiceDate: '11-11-2026', lcDetails: lc, shippingDetails: { ...shipped, blNo: '' } }));
  const final = createStageSnapshot(customs, { commercialInvoiceDate: '11-11-2026', lcDetails: lc, shippingDetails: shipped });
  assert.equal(final.stage, 'FINAL'); assert.deepEqual(final.shippingDetails, shipped);
  assert.deepEqual(customs, before); assert.equal(final.workflowId, customs.workflowId);
  assert.throws(() => createStageSnapshot(final, { commercialInvoiceDate: '', lcDetails: lc, shippingDetails: shipped }));
});
test('LC is required for customs and absent from the proforma details block', () => {
  assert.throws(() => createStageSnapshot(proforma(), { commercialInvoiceDate: '06-11-2026', lcDetails: { lcNo: '', lcDate: '' }, shippingDetails: shipped }));
  assert.ok(!invoiceDetailRows(proforma()).some(row => row.id === 'lc'));
  const customs = createStageSnapshot(proforma(), { commercialInvoiceDate: '06-11-2026', lcDetails: lc, shippingDetails: shipped });
  assert.equal(invoiceDetailRows(customs).find(row => row.id === 'lc')!.value, 'LC-2026-001 / 05-11-2026');
  assert.equal(invoiceDetailRows(customs).find(row => row.id === 'vessel')!.value, '');
});
test('font migration changes older settings to 7 pt once, preserving new preferences', () => {
  assert.equal(normalizeSettings({ ...DEFAULT_SETTINGS, invoiceTemplateVersion: undefined, printTableSize: 10 }).printTableSize, 7);
  assert.equal(normalizeSettings({ ...DEFAULT_SETTINGS, printTableSize: 8 }).printTableSize, 8);
});
test('new proformas use saved parties and numbering remains unique across stage copies', () => {
  const party = { id: 'customer', name: 'New Customer', address: 'Address', country: 'Country' };
  const invoice = createInvoice([INITIAL_DEFAULT_CASE], DEFAULT_COMPANY, DEFAULT_SETTINGS, party, 'Test shipment');
  assert.equal(invoice.stage, 'PROFORMA'); assert.equal(invoice.parties.consignee.name, party.name);
  assert.equal(invoice.workflowId, invoice.id); assert.equal(invoice.lcDetails!.lcNo, '');
  const later = createStageSnapshot({ ...invoice, proformaDate: '04-11-2026', items: structuredClone(INITIAL_DEFAULT_CASE.items) }, { commercialInvoiceDate: '06-11-2026', lcDetails: lc, shippingDetails: shipped });
  assert.notEqual(nextInvoiceNumbers([invoice, later], 'EXP-').proformaNo, invoice.proformaNo);
});

test('invoice numbering starts at 006 for an empty register', () => {
  const numbers = nextInvoiceNumbers([], 'EXP-', new Date('2026-11-04T00:00:00Z'));
  assert.equal(numbers.proformaNo, '006-26-27');
  assert.equal(numbers.commercialInvoiceNo, 'EXP-006-26-27');
});
test('individual undertaking filenames use the proforma number and vehicle identity', () => {
  const invoice = proforma(); const vehicle = invoice.items.find(isVehicleItem)!;
  const name = documentFilename(invoice, 'LETTER_OF_UNDERTAKING', vehicle);
  assert.ok(name.startsWith(invoice.proformaNo)); assert.ok(name.includes(vehicle.chassisNo));
  assert.ok(name.includes('LETTER_OF_UNDERTAKING')); assert.ok(!/[\\/]/.test(name));
});
test('document dates reject malformed and impossible calendar values', () => {
  assert.ok(parseDocumentDate('29-02-2028')); assert.equal(parseDocumentDate('29-02-2027'), null);
  assert.equal(parseDocumentDate('2026-11-05'), null); assert.equal(parseDocumentDate('31-04-2026'), null);
});
test('stage creation blocks duplicate identities, missing identifiers, and impossible weights', () => {
  const invoice = proforma(); const first = invoice.items.find(isVehicleItem)!;
  invoice.items.push({ ...structuredClone(first), id: 'duplicate' });
  assert.match(validateLineItems(invoice.items).join(' '), /Duplicate Chassis/);
  assert.throws(() => createStageSnapshot(invoice, { commercialInvoiceDate: '06-11-2026', lcDetails: lc, shippingDetails: shipped }), /Duplicate Chassis/);
  invoice.items = [{ ...first, chassisNo: '', grossWeight: first.netWeight - 1 }];
  assert.match(validateLineItems(invoice.items).join(' '), /chassis number is required/);
  assert.match(validateLineItems(invoice.items).join(' '), /gross weight cannot be lower/);
});
test('stage creation enforces invoice chronology', () => {
  assert.throws(() => createStageSnapshot(proforma(), { commercialInvoiceDate: '01-10-2026', lcDetails: { ...lc, lcDate: '30-09-2026' }, shippingDetails: shipped }), /before the proforma/);
  assert.throws(() => createStageSnapshot(proforma(), { commercialInvoiceDate: '06-11-2026', lcDetails: { ...lc, lcDate: '07-11-2026' }, shippingDetails: shipped }), /LC date cannot be after/);
});
test('the legacy default application name migrates to Xbook', () => {
  assert.equal(normalizeSettings({ ...DEFAULT_SETTINGS, appName: 'AutoExport' }).appName, 'Xbook');
  assert.equal(normalizeSettings({ ...DEFAULT_SETTINGS, appName: 'Custom name' }).appName, 'Custom name');
});

test('catalog CSV accepts quoted names, colours, and spares without makes', async () => {
  const { parseCatalogCsv, CATALOG_CSV_TEMPLATE, mergeCatalogItems } = await import('../src/utils/catalogCsv');
  const items = parseCatalogCsv('\uFEFF' + CATALOG_CSV_TEMPLATE);
  assert.equal(items.length, 2);
  assert.deepEqual(items[0].colours, ['Black', 'Red', 'Grey']);
  assert.equal(items[0].engineType, 'PETROL ENGINE');
  assert.equal(items[1].make, '');
  assert.equal(items[1].defaultNetWeight, 3.5);
  assert.equal(items[1].defaultBoxCount, undefined);
  const quoted = parseCatalogCsv('name,itemType,make,hsnCode\n"Seat, touring ""deluxe""",spare,,87141090');
  assert.equal(quoted[0].name, 'Seat, touring "deluxe"');
  const merged = mergeCatalogItems([{ ...items[0], id: 'existing', colours: ['Blue'] }], items);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'existing');
  assert.ok(merged[0].colours?.includes('Blue'));
  assert.throws(() => parseCatalogCsv('name,itemType,hsnCode,defaultRate\nSeat,spare,001,-2'), /Row 2.*non-negative/);
  assert.throws(() => parseCatalogCsv('name,itemType,hsnCode\nBike,motorcycle,001'), /vehicle make/);
  assert.throws(() => parseCatalogCsv('name,itemType,hsnCode\n"broken'), /Unclosed/);
});


test('catalog codes remain optional and preserve separate HS and Indian HSN strings', () => {
  const items = parseCatalogCsv('name,itemType,hsCode,hsnCode\nSeat,spare,001234,00871130\nRack,spare,,');
  assert.equal(items[0].hsCode, '001234');
  assert.equal(items[0].hsnCode, '00871130');
  assert.equal(items[1].hsCode, '');
  assert.equal(items[1].hsnCode, '');
});

test('stage snapshots preserve both codes independently for vehicles and spares', () => {
  const original = proforma();
  original.items = original.items.map(item => ({ ...item, hsCode: '001234', hsnCode: '00871130' }));
  const customs = createStageSnapshot(original, { commercialInvoiceDate: '06-11-2026', lcDetails: lc, shippingDetails: shipped });
  const final = createStageSnapshot(customs, { commercialInvoiceDate: '11-11-2026', lcDetails: lc, shippingDetails: shipped });
  for (const invoice of [original, customs, final]) {
    assert.ok(invoice.items.length);
    for (const item of invoice.items) {
      assert.equal(item.hsCode, '001234');
      assert.equal(item.hsnCode, '00871130');
    }
  }
  final.items[0].hsCode = 'changed';
  assert.equal(original.items[0].hsCode, '001234');
  assert.equal(customs.items[0].hsCode, '001234');
});


test('refresh catalog codes preserves shipment details and leaves unmatched lines unchanged', () => {
  const product = { ...INITIAL_CATALOG[0], hsCode: '001234', hsnCode: '00876543' };
  const line = { ...proforma().items[0], catalogId: product.id, hsCode: 'old', hsnCode: 'old' };
  const [updated] = refreshCatalogCodes([line], [product]);
  assert.equal(updated.hsCode, '001234');
  assert.equal(updated.hsnCode, '00876543');
  assert.deepEqual({ ...updated, catalogId: undefined, hsCode: undefined, hsnCode: undefined, fieldSources: undefined, missingFields: undefined }, { ...line, catalogId: undefined, hsCode: undefined, hsnCode: undefined, fieldSources: undefined, missingFields: undefined });
  assert.equal(line.hsCode, 'old');
  assert.equal(refreshCatalogCodes([line], [])[0], line);
  assert.equal(refreshCatalogCodes([line], [{ ...product, hsCode: 'old', hsnCode: 'old' }])[0], line);
});

test('legacy spare matches work and ambiguous products remain unchanged', () => {
  const line = { id: 'part', itemType: 'spare' as const, description: 'Seat', hsnCode: '', units: 1, boxCount: 1, netWeight: 1, grossWeight: 1, unitRate: 1, freight: 0, amount: 1 };
  const product = { ...INITIAL_CATALOG[0], id: 'saved-seat', itemType: 'spare' as const, name: ' seat ', hsCode: '123', hsnCode: '456' };
  assert.equal(refreshCatalogCodes([line], [product])[0].hsCode, '123');
  assert.equal(refreshCatalogCodes([line], [product, { ...product, id: 'duplicate' }])[0], line);
});
