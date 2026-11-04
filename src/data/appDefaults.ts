import { AppSettings, CompanyInfo, ExportCase, Consignee } from '../types/exportTypes';
import { INITIAL_DEFAULT_CASE } from './defaultCase';
import { localDate } from '../utils/storage';

export const DEFAULT_COMPANY: CompanyInfo = {
  exporter: INITIAL_DEFAULT_CASE.parties.exporter,
  bankDetails: INITIAL_DEFAULT_CASE.bankDetails,
  signatory: '',
  signatoryTitle: 'Authorized Signatory',
};

const OLD_UNDERTAKING_TERMS = 'The exporter and consignee agree that the vehicle described in this undertaking is supplied under the referenced proforma invoice, at the stated price and agreed delivery and payment terms.\nThe parties will verify the vehicle identity, condition, and supporting documents before shipment.\nChanges to the agreed specifications or terms must be recorded and accepted by both parties.';
const EXPORTER_UNDERTAKING_DECLARATION = 'That I have taken necessary actions to de-register the vehicle and necessary documents have already been submitted to the authorities in the country of export. As the process takes more than 1-2 months for issuance of the de-registration certificate, I/we take full responsibility at the clearance of the destination country for not meeting the legal requirement (de-registration as per the requirement in Gazette No. 1804/17 - Wednesday, April 03, 2013) at the importing country and request Bureau Veritas to proceed with the temporary registration document for issuing the pre-shipment inspection certificate accordingly.';

export const DEFAULT_SETTINGS: AppSettings = {
  appName: 'Xbook', invoicePrefix: 'EXP-', currency: 'USD', currencySymbol: '$',
  paymentTerms: 'LC AT SIGHT', incoterms: 'CFR COLOMBO SRILANKA, INCOTERM 2020',
  portOfLoading: 'ANY PORT IN INDIA', portOfDischarge: 'COLOMBO, SRI LANKA', countryOfOrigin: 'INDIA',
  declaration: INITIAL_DEFAULT_CASE.declaration, proformaValidity: '30 days from date of issue',
  printBodySize: 12, printTableSize: 7, invoiceTemplateVersion: 2,
  undertakingTerms: EXPORTER_UNDERTAKING_DECLARATION,
  nocText: 'We have no objection to the export of the goods described in the referenced commercial invoice and packaging list to the consignee named below.',
  beneficiaryText: 'We certify that the goods described in the referenced commercial invoice and packaging list have been shipped to the named consignee under the shipping details recorded below. This certificate is issued with reference to the stated letter of credit.',
};

export function normalizeSettings(saved: AppSettings): AppSettings {
  const paymentTerms = !saved.paymentTerms || saved.paymentTerms === 'As agreed' ? DEFAULT_SETTINGS.paymentTerms : saved.paymentTerms;
  const incoterms = !saved.incoterms || ['CFR, INCOTERMS 2020', 'CFR COLOMBO, INCOTERMS 2020'].includes(saved.incoterms) ? DEFAULT_SETTINGS.incoterms : saved.incoterms;
  return { ...DEFAULT_SETTINGS, ...saved, paymentTerms, incoterms, portOfDischarge: saved.portOfDischarge || DEFAULT_SETTINGS.portOfDischarge, appName: !saved.appName || saved.appName === 'AutoExport' ? 'Xbook' : saved.appName, undertakingTerms: !saved.undertakingTerms || saved.undertakingTerms === OLD_UNDERTAKING_TERMS ? EXPORTER_UNDERTAKING_DECLARATION : saved.undertakingTerms, printTableSize: saved.invoiceTemplateVersion === 2 ? saved.printTableSize : 7, invoiceTemplateVersion: 2 };
}

export function nextInvoiceNumbers(cases: ExportCase[], prefix: string, now = new Date()) {
  const startYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const period = `${String(startYear).slice(-2)}-${String(startYear + 1).slice(-2)}`;
  const used = new Set(cases.flatMap(c => [c.proformaNo, c.commercialInvoiceNo]));
  let sequence = Math.max(5, ...cases.map(c => Number(c.proformaNo.match(/^(\d+)-/)?.[1]) || 0)) + 1;
  let proformaNo = `${String(sequence).padStart(3, '0')}-${period}`;
  while (used.has(proformaNo) || used.has(`${prefix}${proformaNo}`)) {
    proformaNo = `${String(++sequence).padStart(3, '0')}-${period}`;
  }
  return { proformaNo, commercialInvoiceNo: `${prefix}${proformaNo}` };
}

export function createInvoice(cases: ExportCase[], company: CompanyInfo, settings: AppSettings, consignee: Consignee, title = ''): ExportCase {
  const { id: _consigneeId, buyerName, buyerAddress, ...party } = consignee;
  const id = crypto.randomUUID();
  return {
    id, workflowId: id, caseTitle: title || `Shipment to ${party.name}`,
    ...nextInvoiceNumbers(cases, settings.invoicePrefix),
    proformaDate: localDate(), commercialInvoiceDate: localDate(),
    proformaValidity: settings.proformaValidity, stage: 'PROFORMA',
    parties: { exporter: { ...company.exporter }, consignee: { ...party }, buyer: { name: buyerName?.trim() || party.name, address: buyerAddress?.trim() || party.address, country: '' } },
    bankDetails: { ...company.bankDetails },
    routing: { portOfLoading: settings.portOfLoading, portOfDischarge: settings.portOfDischarge || 'COLOMBO, SRI LANKA', countryOfOrigin: settings.countryOfOrigin, paymentTerms: settings.paymentTerms, incoterms: settings.incoterms, partialShipment: 'ALLOWED', transhipment: 'ALLOWED' },
    shippingDetails: { vesselName: '', containerNo: '', blNo: '' },
    declaration: settings.declaration, currency: settings.currency, currencySymbol: settings.currencySymbol,
    roundOff: 0, items: [], auditLog: [], lastModified: new Date().toISOString(),
    lcDetails: { lcNo: '', lcDate: '' }, showInvoiceDetails: true, invoiceDetailVisibility: {}, invoiceDetailFields: [],
  };
}
