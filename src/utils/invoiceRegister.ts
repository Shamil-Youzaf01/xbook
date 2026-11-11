import { ExportCase } from '../types/exportTypes';

// Older backups may contain only a customs or final document for a workflow.
export function invoiceRegisterEntries(cases: ExportCase[]): ExportCase[] {
  const entries = new Map<string, ExportCase>();
  for (const invoice of cases) {
    const key = invoice.workflowId || invoice.id;
    const current = entries.get(key);
    if (!current || invoice.stage === 'PROFORMA') entries.set(key, invoice);
  }
  return [...entries.values()];
}
