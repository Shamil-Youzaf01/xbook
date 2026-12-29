import { invoiceReadiness } from './invoiceReadiness';
import { ExportCase, isVehicleItem } from '../types/exportTypes';
import { validateStageTransition } from './invoiceValidation';

export type PackingDetails = { netWeight?: number; grossWeight?: number; boxCount?: number };

export function applyPackingDetails(items: ExportCase['items'], packing: Record<string, PackingDetails>) {
  return items.map((item, index) => {
    const edit = packing[item.id];
    if (!edit) return item;
    const weights = {
      netWeight: edit.netWeight ?? item.netWeight,
      grossWeight: edit.grossWeight ?? item.grossWeight,
    };
    if (Object.values(weights).some(weight => !Number.isFinite(weight) || weight < 0)) {
      throw new Error(`Line ${index + 1}: enter valid non-negative weights.`);
    }
    const missingFields = item.missingFields?.filter(field => !(field in edit));
    if (!missingFields?.some(field => field === 'netWeight' || field === 'grossWeight') && weights.grossWeight < weights.netWeight) {
      throw new Error(`Line ${index + 1}: gross weight cannot be lower than net weight.`);
    }
    const boxCount = isVehicleItem(item) ? undefined : edit.boxCount ?? item.boxCount;
    if (boxCount !== undefined && (!Number.isSafeInteger(boxCount) || boxCount < 0)) {
      throw new Error(`Line ${index + 1}: enter a whole box count of zero or more.`);
    }
    const updated = {
      ...item, ...weights,
      missingFields,
    };
    return isVehicleItem(updated) ? updated : { ...updated, boxCount: boxCount ?? updated.boxCount };
  });
}

export function createStageSnapshot(source: ExportCase, changes: Pick<ExportCase, 'commercialInvoiceDate' | 'lcDetails' | 'shippingDetails'>, packing: Record<string, PackingDetails> = {}): ExportCase {
  if (source.stage === 'FINAL') throw new Error('Final documents are already the last stage.');
  if (!changes.lcDetails?.lcNo.trim() || !changes.lcDetails.lcDate.trim()) throw new Error('Enter the LC number and date.');
  const stage = source.stage === 'PROFORMA' ? 'CUSTOMS' : 'FINAL';
  if (stage === 'FINAL' && (!changes.shippingDetails.vesselName.trim() || !changes.shippingDetails.containerNo.trim() || !changes.shippingDetails.blNo.trim())) throw new Error('Enter the vessel, container and BL number.');
  const sourceItems = stage === 'CUSTOMS' ? source.items.map(item => {
    const edit = packing[item.id];
    if (edit?.grossWeight !== undefined || item.grossWeight !== 0 || !(Number(edit?.netWeight ?? item.netWeight) > 0)) return item;
    return { ...item, missingFields: [...new Set([...(item.missingFields ?? []), 'grossWeight'])] };
  }) : source.items;
  const items = applyPackingDetails(sourceItems, packing);
  const packedSource = { ...source, items };
  const readiness = invoiceReadiness(packedSource, { allowIncompletePacking: stage === 'CUSTOMS' });
  if (readiness.length) throw new Error(readiness.join(' '));
  const errors = validateStageTransition(packedSource, { commercialInvoiceDate: changes.commercialInvoiceDate, lcDate: changes.lcDetails.lcDate });
  if (errors.length) throw new Error(errors.join(' '));
  return {
    ...structuredClone(packedSource), ...changes,
    id: crypto.randomUUID(), workflowId: source.workflowId || source.id, sourceInvoiceId: source.id, stage,
    lcDetails: { ...changes.lcDetails },
    shippingDetails: stage === 'CUSTOMS' ? { vesselName: '', containerNo: '', blNo: '' } : { ...changes.shippingDetails },
    auditLog: [{ id: crypto.randomUUID(), timestamp: new Date().toISOString(), action: `${stage === 'CUSTOMS' ? 'Customs' : 'Final'} document set created`, user: 'App', details: `Created from ${source.stage.toLowerCase()} document ${source.proformaNo}. Earlier documents retained.` }],
    lastModified: new Date().toISOString(),
  };
}
