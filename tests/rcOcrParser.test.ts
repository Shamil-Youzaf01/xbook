import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRcText } from '../src/utils/rcOcrParser';

test('RC labelled fields are extracted without guessing missing fields', () => {
  const fields = parseRcText(`REGISTRATION CERTIFICATE
Maker Name: TEST MOTORS LTD
Model: ROADSTER 350
Chassis No: ME1TEST12345678901
Engine No: ENG1234567
Mfg Date: 08/2023
Colour: BLACK
Cubic Capacity: 349.32 CC
Fuel Type: PETROL`);
  assert.equal(fields.make, 'TEST MOTORS LTD');
  assert.equal(fields.modelName, 'ROADSTER 350');
  assert.equal(fields.chassisNo, 'ME1TEST12345678901');
  assert.equal(fields.engineNo, 'ENG1234567');
  assert.equal(fields.manufacturingMonthYear, '08-2023');
  assert.equal(fields.cc, '349.32');
  assert.equal(fields.fuelType, 'PETROL');
  assert.equal(parseRcText('unreadable').chassisNo, '');
  assert.equal(parseRcText('unreadable').make, '');
  assert.equal(parseRcText('unreadable').manufacturingMonthYear, '');
});

test('identifier spacing is cleaned without substituting ambiguous characters', () => {
  assert.equal(parseRcText('Chassis Number: ME1 O0 12345678901').chassisNo, 'ME1O012345678901');
  assert.equal(parseRcText('Engine No.\nENG1234567').engineNo, 'ENG1234567');
});

test('maker class and engine capacity are not mistaken for manufacturer or engine number', () => {
  const fields = parseRcText("Maker's Name: TEST MOTORS\nMaker's Class: ROADSTER\nEngine Capacity: 350 CC");
  assert.equal(fields.make, 'TEST MOTORS');
  assert.equal(fields.modelName, 'ROADSTER');
  assert.equal(fields.engineNo, '');
  assert.equal(fields.cc, '350');
});
