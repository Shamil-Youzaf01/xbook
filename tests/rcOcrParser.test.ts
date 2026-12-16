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
  assert.equal(fields.manufacturingMonthYear, 'AUG-2023');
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

test('unladen weight on the RC is the per-vehicle net weight in kilograms', () => {
  assert.equal(parseRcText('Unladen weight(kgs): 187').netWeight, '187');
  assert.equal(parseRcText('UNLADEN WEIGHT (KGS) : 187.5').netWeight, '187.5');
  assert.equal(parseRcText('Unladen Weight: 1,250 kg').netWeight, '1250');
  assert.equal(parseRcText('Net Weight (kg): 200').netWeight, '200');
  assert.equal(parseRcText('Gross Vehicle Weight (kgs): 350').netWeight, '');
  assert.equal(parseRcText('Unladen weight(kgs): Not available').netWeight, '');
  assert.equal(parseRcText('No weight recorded').netWeight, '');
});

test('gross vehicle weight maps to gross weight separately from unladen weight', () => {
  const fields = parseRcText('Unladen weight(kgs): 187\nGross Vehicle Weight(kgs): 350');
  assert.equal(fields.netWeight, '187');
  assert.equal(fields.grossWeight, '350');
  assert.equal(parseRcText('GROSS VEHICLE WEIGHT (KGS): 1,250.5').grossWeight, '1250.5');
  assert.equal(parseRcText('Gross Wt (KG): 400').grossWeight, '400');
  assert.equal(parseRcText('Unladen weight(kgs): 187').grossWeight, '');
  assert.equal(parseRcText('Gross Vehicle Weight(kgs): Not available').grossWeight, '');
});

test('registration date and number are separate from manufacture', () => {
  const fields = parseRcText('Date of First Registration: 17/09/2023 Registration No: KL01AB1234\nMfg Date: 08/2023');
  assert.equal(fields.registrationMonthYear, 'SEP-2023');
  assert.equal(fields.manufacturingMonthYear, 'AUG-2023');
  assert.equal(fields.tempRegNo, 'KL01AB1234');
  assert.equal(parseRcText('Regn. Date: 9/2023').registrationMonthYear, 'SEP-2023');
  assert.equal(parseRcText('Mfg Date: 08/2023\nRegistration No: KL01AB1234').registrationMonthYear, '');
});

test('OCR accepts textual and valid full dates and avoids impossible dates', () => {
  assert.equal(parseRcText('Registration Date: OCT-2026').registrationMonthYear, 'OCT-2026');
  assert.equal(parseRcText('Mfg Date: 2026-10-15').manufacturingMonthYear, 'OCT-2026');
  assert.equal(parseRcText('Registration Date: 31/02/2026').registrationMonthYear, '');
});
