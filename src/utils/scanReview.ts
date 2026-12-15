import type { CatalogItem, VehicleItem } from '../types/exportTypes';
import { parseRcText } from './rcOcrParser';

export interface ScanPage { number: number; text: string }
export interface ScanGroup { id: string; pages: number[]; vehicle: VehicleItem; catalogId?: string }
const financial = ['hsnCode', 'unitRate', 'freight', 'netWeight', 'grossWeight'];

export function scanGroup(pages: ScanPage[], sourceName: string): ScanGroup {
  const fields = parseRcText(pages.map(page => page.text).join('\n'));
  return {
    id: crypto.randomUUID(), pages: pages.map(page => page.number),
    vehicle: {
      id: crypto.randomUUID(), itemType: fields.itemType, hsCode: '', hsnCode: '', make: fields.make, modelName: fields.modelName,
      chassisNo: fields.chassisNo, engineNo: fields.engineNo, manufacturingMonthYear: fields.manufacturingMonthYear,
      registrationMonthYear: fields.registrationMonthYear,
      colour: fields.colour, cc: fields.cc, engineType: fields.engineType, tempRegNo: fields.tempRegNo,
      units: 1, netWeight: Number(fields.netWeight) || 0, grossWeight: Number(fields.grossWeight) || 0,
      unitRate: 0, freight: 0, amount: 0, isVerified: false, sourceName, sourcePages: pages.map(page => page.number),
      missingFields: financial.filter(field => field !== 'netWeight' && field !== 'grossWeight' || !fields[field]),
      fieldSources: Object.fromEntries(Object.entries(fields).filter(([, value]) => value).map(([key]) => [key, 'document' as const])),
    },
  };
}

// A new chassis starts a proposed vehicle; pages without a new identity stay with
// the previous vehicle. Staff can split or merge these suggestions before saving.
export function suggestScanGroups(pages: ScanPage[], sourceName: string) {
  const groups: ScanPage[][] = [];
  let chassis = '';
  for (const page of pages) {
    const next = parseRcText(page.text).chassisNo;
    if (!groups.length || (next && chassis && next !== chassis)) groups.push([]);
    groups[groups.length - 1].push(page);
    if (next) chassis = next;
  }
  return groups.map(group => scanGroup(group, sourceName));
}

export function matchCatalog(vehicle: VehicleItem, catalog: CatalogItem[]) {
  const words = (value: string) => value.toLowerCase().replace(/\bused\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const name = words(vehicle.modelName);
  if (!name) return [];
  return catalog.filter(item => item.itemType !== 'spare' && (words(item.name) === name || (name.length >= 5 && (words(item.name).includes(name) || name.includes(words(item.name))))));
}

export function applyCatalog(group: ScanGroup, item: CatalogItem): ScanGroup {
  const vehicle = { ...group.vehicle, catalogId: item.id };
  for (const [key, value] of Object.entries({ make: item.make, modelName: item.name, cc: item.cc, engineType: item.engineType })) {
    if (!vehicle[key as keyof VehicleItem] && value) { Object.assign(vehicle, { [key]: value }); vehicle.fieldSources = { ...vehicle.fieldSources, [key]: 'catalog' }; }
  }
  if (vehicle.itemType === 'other' && item.itemType !== 'spare') vehicle.itemType = item.itemType;
  const values = { hsCode: item.hsCode || '', hsnCode: item.hsnCode, unitRate: item.defaultRate, freight: item.defaultFreight, netWeight: item.defaultNetWeight, grossWeight: item.defaultGrossWeight };
  for (const [key, value] of Object.entries(values)) {
    if (['netWeight', 'grossWeight'].includes(key) && !vehicle.missingFields?.includes(key)) continue;
    Object.assign(vehicle, { [key]: value });
    vehicle.fieldSources = { ...vehicle.fieldSources, [key]: 'catalog' };
    vehicle.missingFields = vehicle.missingFields?.filter(field => field !== key || (key === 'hsnCode' && !value));
  }
  vehicle.amount = vehicle.unitRate * vehicle.units;
  return { ...group, catalogId: item.id, vehicle };
}
