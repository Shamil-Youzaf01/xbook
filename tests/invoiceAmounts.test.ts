import test from 'node:test';
import assert from 'node:assert/strict';
import { allocateFreight, calculateCaseSummary, calculateItemAmounts } from '../src/utils/calculations';
import { INITIAL_DEFAULT_CASE } from '../src/data/defaultCase';
import type { ExportItem } from '../src/types/exportTypes';

test('line amount includes freight once and ignores a stale saved goods amount', () => {
  const item = { ...INITIAL_DEFAULT_CASE.items[0], units: 1, unitRate: 1980, freight: 40, amount: 1980 };
  assert.deepEqual(calculateItemAmounts(item), { fobAmount: 1980, freight: 40, amount: 2020 });
  assert.deepEqual(calculateItemAmounts({ ...item, units: 2 }), { fobAmount: 3960, freight: 40, amount: 4000 });
  assert.equal(calculateItemAmounts({ ...item, freight: 0 }).amount, 1980);
  assert.equal(calculateItemAmounts({ ...item, unitRate: 0 }).amount, 40);
});

test('vehicles and spares use the same amount formula at every invoice stage', () => {
  const items: ExportItem[] = [
    { ...INITIAL_DEFAULT_CASE.items[0], units: 2, unitRate: 1980, freight: 40, amount: 1 },
    { id: 'spares', itemType: 'spare', hsnCode: '87141090', description: 'Spares', units: 3, boxCount: 1, unitRate: 10.25, freight: 7.5, amount: 0, netWeight: 1, grossWeight: 2 },
  ];
  for (const stage of ['PROFORMA', 'CUSTOMS', 'FINAL'] as const) {
    const summary = calculateCaseSummary({ ...INITIAL_DEFAULT_CASE, stage, items, roundOff: -0.25 });
    assert.equal(summary.fobAmount, 3990.75);
    assert.equal(summary.totalFreight, 47.5);
    assert.equal(summary.lineTotal, 4038.25);
    assert.equal(summary.cnfTotal, 4038);
    assert.equal(summary.lineTotal, items.reduce((total, item) => total + calculateItemAmounts(item).amount, 0));
  }
});

test('monetary totals round decimal values to cents', () => {
  const item = { ...INITIAL_DEFAULT_CASE.items[0], units: 3, unitRate: 0.1, freight: 0.2 };
  assert.deepEqual(calculateItemAmounts(item), { fobAmount: 0.3, freight: 0.2, amount: 0.5 });
});


test('total freight is allocated by quantity multiplied by rate, including spare parts', () => {
  const bike = { ...INITIAL_DEFAULT_CASE.items[0], id: 'bike', units: 2, unitRate: 1842, freight: 0 };
  const spare: ExportItem = { id: 'spares', itemType: 'spare', description: 'Spare parts', hsnCode: '', units: 4, boxCount: 1, unitRate: 79, freight: 0, amount: 0, netWeight: 0, grossWeight: 0 };
  const items = allocateFreight([bike, spare], 400);
  assert.deepEqual(items.map(item => item.freight), [368.4, 31.6]);
  assert.equal(calculateCaseSummary({ ...INITIAL_DEFAULT_CASE, items, roundOff: 0 }).cnfTotal, 4400);
  assert.deepEqual(allocateFreight([bike, { ...spare, units: 0 }], 400).map(item => item.freight), [400, 0]);
});

test('freight rounding preserves the exact total and stable allocations after reorder', () => {
  const items = ['b', 'a', 'c'].map(id => ({ ...INITIAL_DEFAULT_CASE.items[0], id, units: 1, unitRate: 1 }));
  const allocated = allocateFreight(items, 0.02);
  assert.deepEqual(allocated.map(item => item.freight), [0.01, 0.01, 0]);
  assert.deepEqual(allocateFreight([...items].reverse(), 0.02).map(item => item.freight), [0, 0.01, 0.01]);
  assert.deepEqual(allocateFreight(items.map(item => ({ ...item, unitRate: 0 })), 400).map(item => item.freight), [0, 0, 0]);
});
