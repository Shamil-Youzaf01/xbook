import type { CatalogItem, VehicleItem } from '../types/exportTypes';
import { parseRcText } from './rcOcrParser';
import { catalogColours, uniqueColours } from './catalogItems';
import { splitEngineDetails } from './engineDetails';

export interface ScanPage { number: number; text: string }
export type IdentityField = 'chassisNo' | 'engineNo';
export interface ScanGroup { id: string; vehicle: VehicleItem; conflicts: IdentityField[]; catalogId?: string }
const financial = ['hsnCode', 'unitRate', 'freight', 'netWeight', 'grossWeight'];

export function scanGroup(pages: ScanPage[], sourceName: string): ScanGroup {
  const certificates = pages.filter(page => /temp[oe]r[oa]ry\s+certificate\s+of\s+registration/i.test(page.text));
  const certificate = parseRcText(certificates.map(page => page.text).join('\n'));
  const fields = parseRcText([...certificates, ...pages.filter(page => !certificates.includes(page))].map(page => page.text).join('\n'));
  for (const key of ['make', 'modelName', 'colour', 'tempRegNo', 'registrationMonthYear'] as const) {
    if (certificate[key]) fields[key] = certificate[key];
  }
  fields.grossWeight = fields.netWeight;
  const pageFields = pages.length > 1 ? pages.map(page => parseRcText(page.text)) : [fields];
  const conflicts: IdentityField[] = [];
  for (const key of ['chassisNo', 'engineNo'] as const) {
    if (certificate[key]) { fields[key] = certificate[key]; continue; }
    const values = [...new Set(pageFields.map(page => page[key]).filter(Boolean))];
    if (values.length > 1) conflicts.push(key);
    fields[key] = values.length === 1 ? values[0] : '';
  }
  return {
    id: crypto.randomUUID(), conflicts,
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

const words = (value: string) => value.normalize('NFKC').toLowerCase().replace(/\bused\b/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function matchCatalog(vehicle: VehicleItem, catalog: CatalogItem[]) {
  const name = words(vehicle.modelName);
  if (!name) return [];
  return catalog.filter(item => item.itemType !== 'spare' && (words(item.name) === name || (name.length >= 5 && (words(item.name).includes(name) || name.includes(words(item.name))))));
}

export function matchingScanProducts(vehicle: VehicleItem, catalog: CatalogItem[]) {
  const make = words(vehicle.make);
  const model = words(vehicle.modelName);
  if (!make || !model) return [];
  return catalog.filter(item => item.itemType !== 'spare' && words(item.make) === make && words(item.name) === model);
}

export function saveScannedModels(vehicles: VehicleItem[], catalog: CatalogItem[]) {
  let nextCatalog = catalog;
  const items = vehicles.map(vehicle => {
    const selected = nextCatalog.find(item => item.id === vehicle.catalogId && item.itemType !== 'spare');
    const matches = selected ? [selected] : matchingScanProducts(vehicle, nextCatalog);
    if (matches.length > 1) return vehicle;
    const saved = matches[0];
    if (saved) {
      const colours = uniqueColours([...catalogColours(saved), vehicle.colour]);
      if (colours.length > catalogColours(saved).length) {
        nextCatalog = nextCatalog.map(item => item.id === saved.id ? { ...item, colours } : item);
      }
      return { ...vehicle, catalogId: saved.id };
    }
    if (!vehicle.make.trim() || !vehicle.modelName.trim()) return vehicle;
    const product: CatalogItem = {
      id: crypto.randomUUID(), itemType: vehicle.itemType, name: vehicle.modelName.trim(), make: vehicle.make.trim(),
      ...splitEngineDetails(vehicle.cc, vehicle.engineType),
      colours: uniqueColours([vehicle.colour]), hsCode: vehicle.hsCode?.trim() ?? '', hsnCode: vehicle.hsnCode.trim(),
      defaultNetWeight: vehicle.netWeight, defaultGrossWeight: vehicle.grossWeight,
      defaultRate: vehicle.unitRate, defaultFreight: vehicle.freight,
    };
    nextCatalog = [...nextCatalog, product];
    return { ...vehicle, catalogId: product.id };
  });
  return { items, catalog: nextCatalog };
}

export function applyCatalog(group: ScanGroup, item: CatalogItem, fillMissingOnly = false): ScanGroup {
  const vehicle = { ...group.vehicle, catalogId: item.id };
  for (const [key, value] of Object.entries({ make: item.make, modelName: item.name, cc: item.cc, engineType: item.engineType })) {
    if (!vehicle[key as keyof VehicleItem] && value) { Object.assign(vehicle, { [key]: value }); vehicle.fieldSources = { ...vehicle.fieldSources, [key]: 'catalog' }; }
  }
  if (vehicle.itemType === 'other' && item.itemType !== 'spare') vehicle.itemType = item.itemType;
  const values = { hsCode: item.hsCode || '', hsnCode: item.hsnCode, unitRate: item.defaultRate, freight: item.defaultFreight, netWeight: item.defaultNetWeight, grossWeight: item.defaultNetWeight };
  for (const [key, value] of Object.entries(values)) {
    if (fillMissingOnly && !vehicle.missingFields?.includes(key) && vehicle[key as keyof VehicleItem] !== '') continue;
    if (['netWeight', 'grossWeight'].includes(key) && !vehicle.missingFields?.includes(key)) continue;
    Object.assign(vehicle, { [key]: value });
    vehicle.fieldSources = { ...vehicle.fieldSources, [key]: 'catalog' };
    vehicle.missingFields = vehicle.missingFields?.filter(field => field !== key || (key === 'hsnCode' && !value));
  }
  vehicle.amount = vehicle.unitRate * vehicle.units;
  return { ...group, catalogId: item.id, vehicle };
}
