import type { ExportCase } from '../types/exportTypes';
import { isVehicleItem } from '../types/exportTypes';
import { parseDocumentDate, validateLineItems } from './invoiceValidation';
import { calculateCaseSummary, isValidFreightTotal } from './calculations';

export function invoiceReadiness(invoice: ExportCase, { allowIncompletePacking = false } = {}) {
  const issues = validateLineItems(invoice.items);
  if (invoice.allocatedFreightTotal !== undefined &&
    (!isValidFreightTotal(invoice.allocatedFreightTotal) || calculateCaseSummary(invoice).totalFreight !== invoice.allocatedFreightTotal)) {
    issues.push('Enter positive item rates and quantities to allocate the total freight.');
  }
  if (!invoice.parties.consignee.name.trim() || !invoice.parties.consignee.address.trim()) issues.push('Complete the consignee name and address.');
  if (!parseDocumentDate(invoice.proformaDate)) issues.push('Enter a valid proforma date.');
  if (invoice.stage !== 'PROFORMA' && !parseDocumentDate(invoice.commercialInvoiceDate)) issues.push('Enter a valid commercial invoice date.');
  if (invoice.stage !== 'PROFORMA' && (!invoice.lcDetails?.lcNo.trim() || !parseDocumentDate(invoice.lcDetails?.lcDate || ''))) issues.push('Complete the LC number and date.');
  if (invoice.stage === 'FINAL') {
    if (!invoice.shippingDetails.vesselName.trim() || !invoice.shippingDetails.containerNo.trim() || !invoice.shippingDetails.blNo.trim()) issues.push('Complete the vessel, container and bill of lading number.');
  }
  invoice.items.forEach((item, index) => {
    const missing = item.missingFields?.filter(field =>
      !['hsCode', 'hsnCode'].includes(field) &&
      !(allowIncompletePacking && ['netWeight', 'grossWeight', 'boxCount'].includes(field)));
    if (missing?.length) issues.push(`Item ${index + 1}: enter ${missing.map(field =>
      ({ unitRate: 'unit rate', netWeight: 'net weight', grossWeight: 'gross weight', boxCount: 'box count' }[field] || field)).join(', ')}.`);
    if (isVehicleItem(item) && item.isVerified === false) issues.push(`Item ${index + 1}: verify chassis and engine numbers against the RC.`);
  });
  return [...new Set(issues)];
}
