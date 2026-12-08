import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeEngineType, validateEngineNumber } from '../src/utils/engineValidation';
import { parseRcText } from '../src/utils/rcOcrParser';
import { validateLineItems } from '../src/utils/invoiceValidation';
import { INITIAL_DEFAULT_CASE } from '../src/data/defaultCase';

test('engine numbers need letters and digits and reject fuel descriptions', () => {
  for (const number of ['ENG1234567', 'qa-engine-1', 'AB12/3456', 'T-525*05041*']) assert.equal(validateEngineNumber(number), null);
  for (const number of ['', 'PETROL', 'DIESEL', 'Petrol (E20)', 'PETROLE20', 'DIESEL123', 'Petrol E20 Engine', 'E20', 'BS6', '123456', 'NOT AVAILABLE', 'AB(123)']) assert.ok(validateEngineNumber(number), number);
});

test('OCR accepts only labelled engine identifiers and separates fuel grades', () => {
  const good = parseRcText('Engine No: ENG1234567\nFuel Type: PETROL (E20)');
  assert.equal(good.engineNo, 'ENG1234567');
  assert.equal(good.engineType, 'PETROL ENGINE');
  for (const text of ['Engine No: Petrol (E20)', 'Engine Number: Petrol E20', 'Engine No:\nFuel Type: PETROL (E20)']) {
    const fields = parseRcText(text);
    assert.equal(fields.engineNo, '');
    assert.ok(fields.engineNumberWarning);
  }
  assert.equal(parseRcText('Engine: PETROL (E20)').engineNo, '');
  assert.equal(parseRcText('Engine Type: Diesel').engineType, 'DIESEL ENGINE');
});

test('engine type normalizes to petrol or diesel, without guessing unsupported fuels', () => {
  assert.equal(normalizeEngineType('PETROL (E20)'), 'PETROL ENGINE');
  assert.equal(normalizeEngineType('DIESEL ENGINE'), 'DIESEL ENGINE');
  assert.equal(normalizeEngineType('petrol / diesel'), '');
  assert.equal(normalizeEngineType('CNG'), '');
});

test('invoice validation blocks a fuel description in the engine-number field', () => {
  const item = { ...INITIAL_DEFAULT_CASE.items[0], engineNo: 'PETROL (E20)' };
  assert.ok(validateLineItems([item]).some(error => /engine number/i.test(error)));
});
