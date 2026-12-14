import type { ExportCase } from '../types/exportTypes';
import { isVehicleItem } from '../types/exportTypes';
import { parseDocumentDate, validateLineItems } from './invoiceValidation';

export function invoiceReadiness(invoice: ExportCase) {
  const issues = validateLineItems(invoice.items);
  if (!invoice.parties.consignee.name.trim() || !invoice.parties.consignee.address.trim()) issues.push('Complete the consignee name and address.');
  if (!parseDocumentDate(invoice.proformaDate)) issues.push('Enter a valid proforma date.');
  if (invoice.stage !== 'PROFORMA' && !parseDocumentDate(invoice.commercialInvoiceDate)) issues.push('Enter a valid commercial invoice date.');
  if (invoice.stage !== 'PROFORMA' && (!invoice.lcDetails?.lcNo.trim() || !parseDocumentDate(invoice.lcDetails?.lcDate || ''))) issues.push('Complete the LC number and date.');
  if (invoice.stage === 'FINAL') {
    if (!invoice.shippingDetails.vesselName.trim() || !invoice.shippingDetails.containerNo.trim() || !invoice.shippingDetails.blNo.trim()) issues.push('Complete the vessel, container and bill of lading number.');
    if (!parseDocumentDate(invoice.shippingDetails.blDate || '') || !parseDocumentDate(invoice.shippingDetails.shipmentDate || '')) issues.push('Complete the bill of lading and shipment dates.');
  }
  invoice.items.forEach((item, index) => {
    if (item.missingFields?.filter(field => !['hsCode', 'hsnCode'].includes(field)).length) issues.push(`Item ${index + 1}: enter ${item.missingFields.filter(field => !['hsCode', 'hsnCode'].includes(field)).map(field => ({ unitRate: 'unit rate', netWeight: 'net weight', grossWeight: 'gross weight', hsnCode: 'HSN code' }[field] || field)).join(', ')}.`);
    if (isVehicleItem(item) && item.isVerified === false) issues.push(`Item ${index + 1}: verify chassis and engine numbers against the RC.`);
  });
  return [...new Set(issues)];
}
