import { readFileSync } from 'node:fs';
import { vinError } from '../src/utils/vinValidator';
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCatalog, scanGroup, saveScannedModels } from '../src/utils/scanReview';
import { invoiceReadiness } from '../src/utils/invoiceReadiness';
import { INITIAL_DEFAULT_CASE } from '../src/data/defaultCase';
import { INITIAL_CATALOG } from '../src/data/defaultCatalog';

test('one PDF stays one vehicle and conflicting identifiers are cleared', () => {
  const group = scanGroup([
    { number: 1, text: 'Chassis No: ME1AAA12345678901\nEngine No: ENG12345' },
    { number: 2, text: 'Colour: RED' },
    { number: 3, text: 'Chassis No: ME1BBB12345678901\nEngine No: ENG67890' },
  ], 'private.pdf');
  assert.deepEqual(group.vehicle.sourcePages, [1, 2, 3]);
  assert.deepEqual(group.conflicts, ['chassisNo', 'engineNo']);
  assert.equal(group.vehicle.chassisNo, '');
  assert.equal(group.vehicle.engineNo, '');
  assert.equal(group.vehicle.colour, 'RED');
  assert.ok(group.vehicle.missingFields?.includes('unitRate'));
  assert.equal(group.vehicle.isVerified, false);
  assert.ok(invoiceReadiness({ ...INITIAL_DEFAULT_CASE, items: [group.vehicle] }).length > 0);
});

test('scanned model is saved once and links different vehicles without storing their identifiers', () => {
  const first = scanGroup([{ number: 1, text: 'Make: TEST MOTORS\nModel: ROADSTER 350\nChassis No: ME1AAA12345678901\nColour: Red' }], 'one.pdf').vehicle;
  const second = { ...first, id: 'second', chassisNo: 'ME1BBB12345678901', modelName: ' roadster 350 ', colour: 'Black' };
  const saved = saveScannedModels([first, second], []);
  assert.equal(saved.catalog.length, 1);
  assert.deepEqual(saved.catalog[0].colours, ['Red', 'Black']);
  assert.ok(saved.items.every(item => item.catalogId === saved.catalog[0].id));
  assert.ok(!('chassisNo' in saved.catalog[0]));
  assert.equal(saved.catalog[0].defaultMfgYear, undefined);
});

test('explicit saved-product selection fills commercial defaults, preserving RC identifiers and weights', () => {
  const group = scanGroup([{ number: 1, text: 'Chassis No: ME1AAA12345678901\nEngine No: ENG12345\nUnladen weight(kgs): 187' }], 'private.pdf');
  const product = { ...INITIAL_CATALOG[0], hsCode: '001234', hsnCode: '00871130', defaultNetWeight: 200, defaultRate: 1250, defaultFreight: 40 };
  const matched = applyCatalog(group, product);
  assert.equal(matched.vehicle.chassisNo, group.vehicle.chassisNo);
  assert.equal(matched.vehicle.colour, '');
  const coloured = applyCatalog({ ...group, vehicle: { ...group.vehicle, colour: 'Red' } }, product);
  assert.equal(coloured.vehicle.colour, 'Red');
  assert.equal(matched.vehicle.engineNo, group.vehicle.engineNo);
  assert.equal(matched.vehicle.netWeight, 187);
  assert.equal(matched.vehicle.unitRate, 1250);
  assert.equal(matched.vehicle.hsnCode, product.hsnCode);
  assert.equal(matched.vehicle.hsCode, product.hsCode);
  assert.equal(matched.vehicle.fieldSources?.unitRate, 'catalog');
  assert.ok(!matched.vehicle.missingFields?.includes('unitRate'));
  assert.equal(group.vehicle.unitRate, 0);
});

test('later-stage readiness requires LC and shipping data without preventing draft storage', () => {
  const issues = invoiceReadiness({ ...INITIAL_DEFAULT_CASE, stage: 'FINAL', lcDetails: { lcNo: '', lcDate: '' }, shippingDetails: { vesselName: '', containerNo: '', blNo: '' } });
  assert.ok(issues.some(issue => issue.includes('LC number')));
  assert.ok(issues.some(issue => issue.includes('vessel')));
  assert.ok(!issues.some(issue => issue.includes('shipment dates')));
});

test('temporary certificate and Form 20 supply a single vehicle record', () => {
  const text = readFileSync(new URL('./fixtures/temperory certificate of registration.txt', import.meta.url), 'utf8');
  const pages = text.split('--- PAGE BREAK ---').map((text, i) => ({ number: i + 1, text }));
  const { vehicle } = scanGroup(pages, 'example.pdf');
  assert.equal(vehicle.tempRegNo, 'TEST TEMP 123');
  assert.equal(vehicle.make, 'Example Motors');
  assert.equal(vehicle.modelName, 'Example 350');
  assert.equal(vehicle.colour, 'BLUE');
  assert.equal(vehicle.chassisNo, 'ME1TEST1234567890');
  assert.equal(vehicle.engineNo, 'SAMPLEENG01');
  assert.equal(vehicle.registrationMonthYear, 'OCT-2026');
  assert.equal(vehicle.manufacturingMonthYear, 'SEP-2026');
  assert.equal(vehicle.cc, '349.34');
  assert.equal(vehicle.netWeight, 187);
  assert.equal(vehicle.grossWeight, 187);
});

test('VIN validation enforces the same 17-character format for cars, bikes, and scooters', () => {
  for (const type of ['car', 'motorcycle', 'scooter'] as const) {
    assert.equal(vinError('ME1TEST1234567890', type), undefined);
    assert.match(vinError('ME1TEST123456789', type) ?? '', /exactly 17/);
    assert.match(vinError('ME1TEST12345 78901', type) ?? '', /without spaces/);
    assert.match(vinError('ME1TEST12345-78901', type) ?? '', /symbols/);
  }
});
