import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCatalog, scanGroup, suggestScanGroups } from '../src/utils/scanReview';
import { invoiceReadiness } from '../src/utils/invoiceReadiness';
import { INITIAL_DEFAULT_CASE } from '../src/data/defaultCase';
import { INITIAL_CATALOG } from '../src/data/defaultCatalog';

test('PDF pages group by distinct chassis and keep continuation pages', () => {
  const groups = suggestScanGroups([{ number: 1, text: 'Chassis No: ME1AAA12345678901\nEngine No: ENG12345' }, { number: 2, text: 'Additional RC details' }, { number: 3, text: 'Chassis No: ME1BBB12345678901\nEngine No: ENG67890' }], 'private.pdf');
  assert.equal(groups.length, 2);
  assert.deepEqual(groups[0].pages, [1, 2]);
  assert.deepEqual(groups[1].pages, [3]);
  assert.ok(groups[0].vehicle.missingFields?.includes('unitRate'));
  assert.equal(groups[0].vehicle.isVerified, false);
  assert.ok(invoiceReadiness({ ...INITIAL_DEFAULT_CASE, items: groups.map(group => group.vehicle) }).length > 0);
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
