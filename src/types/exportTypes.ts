export type DocumentStage = 'PROFORMA' | 'CUSTOMS' | 'FINAL';

export type ItemType = 'motorcycle' | 'scooter' | 'car' | 'commercial' | 'tractor' | 'spare' | 'other';

export interface BaseItem {
  id: string;
  catalogId?: string;
  itemType: ItemType;
  hsCode?: string; // Export / destination HS code, independent of Indian HSN
  hsnCode: string;
  netWeight: number; // KG per vehicle, or per piece for spares
  grossWeight: number; // KG per vehicle, or per piece for spares
  units: number;
  unitRate: number; // in USD or invoice currency
  freight: number; // in USD
  amount: number; // in USD (units * unitRate)
  isVerified?: boolean;
  missingFields?: string[];
  fieldSources?: Record<string, 'document' | 'catalog' | 'manual'>;
  sourcePages?: number[];
  sourceName?: string;
}

export interface VehicleItem extends BaseItem {
  itemType: 'motorcycle' | 'scooter' | 'car' | 'commercial' | 'tractor' | 'other';
  make: string;
  modelName: string;
  manufacturingMonthYear: string; // e.g. "JUL-2026"
  chassisNo: string; // Unique VIN / Chassis
  engineNo: string;
  colour: string;
  cc: string;
  engineType?: string;
  registrationMonthYear?: string;
  tempRegNo?: string;
  extraAttributes?: Record<string, string>;
}

export interface SpareItem extends BaseItem {
  itemType: 'spare';
  description: string;
  boxCount: number; // e.g. 9 BOX
  packageDimensions?: string;
}

export type ExportItem = VehicleItem | SpareItem;

export function isVehicleItem(item: ExportItem): item is VehicleItem {
  return item.itemType !== 'spare';
}

/**
 * Master catalog definition for a vehicle model or spare item.
 * Does NOT contain unique instance values like Engine Number or Chassis Number.
 */
export interface CatalogItem {
  id: string;
  itemType: ItemType;
  make: string;
  name: string; // e.g. "USED JAWA 42 BOBBER" or "LCB FORT KNOX TOP BOX"
  cc?: string; // e.g. "334"; legacy values may include CC and engine type
  engineType?: string;
  hsCode?: string; // Export / destination HS code, independent of Indian HSN
  hsnCode: string;
  defaultNetWeight: number;
  defaultGrossWeight: number;
  defaultRate: number;
  defaultFreight: number;
  defaultColour?: string;
  colours?: string[];
  defaultBoxCount?: number;
  defaultMfgYear?: string;
}

export interface Parties {
  exporter: {
    name: string;
    address: string;
    phone: string;
    email: string;
    gst: string;
    pan?: string;
    lutNo?: string;
    lutDate?: string;
  };
  consignee: {
    name: string;
    address: string;
    country: string;
    phone?: string;
    email?: string;
  };
  buyer: {
    name: string;
    address: string;
    country: string;
  };
  notifyParty?: {
    name: string;
    address: string;
  };
}

export interface Routing {
  portOfLoading: string;
  portOfDischarge: string;
  countryOfOrigin: string;
  paymentTerms: string;
  incoterms: string;
  partialShipment: string;
  transhipment: string;
}

export interface ShippingDetails {
  vesselName: string;
  voyageNo?: string;
  containerNo: string;
  sealNo?: string;
  blNo: string;
  blDate?: string;
  shippingBillNo?: string;
  shippingBillDate?: string;
  shipmentDate?: string;
}

export interface InvoiceDetailField { id: string; label: string; value: string; enabled: boolean }
export interface LetterheadImage { dataUrl: string; name: string; width: number; height: number }

export interface BankDetails {
  acName: string;
  accountNumber: string;
  bankName: string;
  ifscCode: string;
  swiftCode: string;
  branchAddress: string;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  action: string;
  user: string;
  details: string;
}

export interface InvoiceSectionHeading {
  id: string;
  title: string;
  beforeItemId?: string;
}

export interface ExportCase {
  id: string;
  caseTitle: string;
  proformaNo: string; // e.g. "005-26-27"
  proformaDate: string; // e.g. "12-10-2026"
  proformaValidity: string;
  commercialInvoiceNo: string; // e.g. "EXP-005-26-27"
  commercialInvoiceDate: string; // e.g. "27-10-2026"
  stage: DocumentStage;
  parties: Parties;
  routing: Routing;
  shippingDetails: ShippingDetails;
  bankDetails: BankDetails;
  declaration: string;
  currency: string;
  currencySymbol: string;
  roundOff: number;
  allocatedFreightTotal?: number;
  items: ExportItem[];
  packingList?: Record<string, { packages?: number; carton?: string; grossWeight?: number; netWeight?: number }>;
  sectionHeadings?: InvoiceSectionHeading[];
  auditLog: AuditEntry[];
  lastModified: string;
  workflowId?: string;
  sourceInvoiceId?: string;
  lcDetails?: { lcNo: string; lcDate: string; issuingBank?: string };
  showInvoiceDetails?: boolean;
  invoiceDetailVisibility?: Record<string, boolean>;
  invoiceDetailFields?: InvoiceDetailField[];
}

export type AppView = 'invoices' | 'items' | 'consignees' | 'general';

export type Consignee = Parties['consignee'] & {
  id: string;
  buyerName?: string;
  buyerAddress?: string;
};

export interface CompanyInfo {
  exporter: Parties['exporter'];
  bankDetails: BankDetails;
  signatory: string;
  signatoryTitle: string;
  sealImage?: LetterheadImage;
}

export interface AppSettings {
  appName: string;
  invoicePrefix: string;
  currency: string;
  currencySymbol: string;
  paymentTerms: string;
  incoterms: string;
  portOfLoading: string;
  portOfDischarge?: string;
  countryOfOrigin: string;
  declaration: string;
  proformaValidity: string;
  printBodySize: number;
  printTableSize: number;
  invoiceTemplateVersion?: number;
  headerImage?: LetterheadImage;
  footerImage?: LetterheadImage;
  undertakingTerms?: string;
  nocText?: string;
  beneficiaryText?: string;
}
