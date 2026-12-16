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
  assert.ok(issues.some(issue => issue.includes('shipment dates')));
});
