import { invoiceReadiness } from './invoiceReadiness';
import { ExportCase } from '../types/exportTypes';
import { validateStageTransition } from './invoiceValidation';

export function createStageSnapshot(source: ExportCase, changes: Pick<ExportCase, 'commercialInvoiceDate' | 'lcDetails' | 'shippingDetails'>): ExportCase {
  if (source.stage === 'FINAL') throw new Error('Final documents are already the last stage.');
  if (!changes.lcDetails?.lcNo.trim() || !changes.lcDetails.lcDate.trim()) throw new Error('Enter the LC number and date.');
  const stage = source.stage === 'PROFORMA' ? 'CUSTOMS' : 'FINAL';
  if (stage === 'FINAL' && (!changes.shippingDetails.vesselName.trim() || !changes.shippingDetails.containerNo.trim() || !changes.shippingDetails.blNo.trim() || !changes.shippingDetails.blDate?.trim() || !changes.shippingDetails.shipmentDate?.trim())) throw new Error('Enter the vessel, container, BL number, BL date, and shipment date.');
  const readiness = invoiceReadiness(source);
  if (readiness.length) throw new Error(readiness.join(' '));
  const errors = validateStageTransition(source, { commercialInvoiceDate: changes.commercialInvoiceDate, lcDate: changes.lcDetails.lcDate, blDate: stage === 'FINAL' ? changes.shippingDetails.blDate : undefined, shipmentDate: stage === 'FINAL' ? changes.shippingDetails.shipmentDate : undefined });
  if (errors.length) throw new Error(errors.join(' '));
  return {
    ...structuredClone(source), ...changes,
    id: crypto.randomUUID(), workflowId: source.workflowId || source.id, sourceInvoiceId: source.id, stage,
    lcDetails: { ...changes.lcDetails },
    shippingDetails: stage === 'CUSTOMS' ? { vesselName: '', containerNo: '', blNo: '' } : { ...changes.shippingDetails },
    auditLog: [{ id: crypto.randomUUID(), timestamp: new Date().toISOString(), action: `${stage === 'CUSTOMS' ? 'Customs' : 'Final'} document set created`, user: 'App', details: `Created from ${source.stage.toLowerCase()} document ${source.proformaNo}. Earlier documents retained.` }],
    lastModified: new Date().toISOString(),
  };
}
