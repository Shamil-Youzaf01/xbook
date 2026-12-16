import { ExportCase, ExportItem, isVehicleItem } from '../types/exportTypes';
import { checkDuplicates, vinError } from './vinValidator';
import { validateEngineNumber } from './engineValidation';

const DATE_PATTERN = /^(0[1-9]|[12]\d|3[01])-(0[1-9]|1[0-2])-\d{4}$/;

export function parseDocumentDate(value: string) {
  if (!DATE_PATTERN.test(value.trim())) return null;
  const [day, month, year] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date : null;
}

export function validateLineItems(items: ExportItem[]) {
  const errors: string[] = [];
  if (!items.length) return ['Add at least one invoice item.'];
  const vehicles = items.filter(isVehicleItem);
  const duplicates = checkDuplicates(vehicles.map(item => ({ id: item.id, chassisNo: item.chassisNo, engineNo: item.engineNo })));
  if (duplicates.message) errors.push(duplicates.message);
  items.forEach((item, index) => {
    const label = `Item ${index + 1}`;
    if (!Number.isFinite(item.units) || item.units <= 0) errors.push(`${label}: quantity must be greater than zero.`);
    if (![item.unitRate, item.freight, item.netWeight, item.grossWeight].every(value => Number.isFinite(value) && value >= 0)) errors.push(`${label}: rates, freight, and weights cannot be negative.`);
    if (item.grossWeight < item.netWeight) errors.push(`${label}: gross weight cannot be lower than net weight.`);
    if (isVehicleItem(item)) {
      if (!item.chassisNo.trim()) errors.push(`${label}: chassis number is required.`);
      const chassisError = item.chassisNo.trim() && vinError(item.chassisNo, item.itemType);
      if (chassisError) errors.push(`${label}: ${chassisError}`);
      const engineError = validateEngineNumber(item.engineNo);
      if (engineError) errors.push(`${label}: ${engineError}`);
      if (!item.modelName.trim()) errors.push(`${label}: vehicle model is required.`);
    }
  });
  return [...new Set(errors)];
}

export function validateStageTransition(invoice: ExportCase, next: { commercialInvoiceDate: string; lcDate: string; blDate?: string; shipmentDate?: string }) {
  const errors = validateLineItems(invoice.items);
  const proforma = parseDocumentDate(invoice.proformaDate);
  const commercial = parseDocumentDate(next.commercialInvoiceDate);
  const lc = parseDocumentDate(next.lcDate);
  if (!proforma) errors.push('Enter a valid proforma date in DD-MM-YYYY format.');
  if (!commercial) errors.push('Enter a valid invoice date in DD-MM-YYYY format.');
  if (!lc) errors.push('Enter a valid LC date in DD-MM-YYYY format.');
  if (proforma && commercial && commercial < proforma) errors.push('The commercial invoice date cannot be before the proforma date.');
  if (lc && commercial && lc > commercial) errors.push('The LC date cannot be after the commercial invoice date.');
  if (next.blDate || next.shipmentDate) {
    const bl = parseDocumentDate(next.blDate || ''); const shipment = parseDocumentDate(next.shipmentDate || '');
    if (!bl) errors.push('Enter a valid BL date in DD-MM-YYYY format.');
    if (!shipment) errors.push('Enter a valid shipment date in DD-MM-YYYY format.');
    if (shipment && bl && bl < shipment) errors.push('The BL date cannot be before the shipment date.');
  }
  return [...new Set(errors)];
}
