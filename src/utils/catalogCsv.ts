import { displayMonthYear } from './monthYear';
import { catalogColours, uniqueColours } from './catalogItems';
import { CatalogItem, ItemType } from '../types/exportTypes';
import { splitEngineDetails } from './engineDetails';

export const CATALOG_CSV_TEMPLATE = 'name,itemType,make,hsnCode,hsCode,cc,engineType,colours,defaultNetWeight,defaultGrossWeight,defaultRate,defaultFreight,defaultMfgYear\r\n"Classic 350",motorcycle,"Royal Enfield",87113010,,349.34,Petrol,"Black|Red|Grey",195,195,2450,45,06-2026\r\n"Touring seat",spare,,87141090,,,,,3.5,4.2,48,5,\r\n';

export function parseCatalogCsv(source: string): CatalogItem[] {
  const rows: string[][] = []; let row: string[] = [], cell = '', quoted = false;
  const text = source.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') { if (quoted && text[i + 1] === '"') { cell += '"'; i++; } else quoted = !quoted; }
    else if (!quoted && (char === ',' || char === '\n' || char === '\r')) {
      row.push(cell.trim()); cell = '';
      if (char !== ',') { if (row.some(Boolean)) rows.push(row); row = []; if (char === '\r' && text[i + 1] === '\n') i++; }
    } else cell += char;
  }
  if (quoted) throw new Error('Unclosed quoted field in CSV.');
  row.push(cell.trim()); if (row.some(Boolean)) rows.push(row);
  const headers = rows.shift()?.map(h => h.toLowerCase()) || [];
  for (const required of ['name', 'itemtype']) if (!headers.includes(required)) throw new Error(`Missing column: ${required}. Download the template for the expected columns.`);
  if (!rows.length) throw new Error('The CSV contains no items.');
  if (rows.length > 5000) throw new Error('Import up to 5,000 items at a time.');
  return rows.map((values, index) => {
    const get = (key: string) => values[headers.indexOf(key.toLowerCase())] || '';
    const fail = (message: string): never => { throw new Error(`Row ${index + 2}: ${message}`); };
    if (values.length > headers.length) fail('Too many fields. Put names containing commas in double quotes.');
    const itemType = get('itemType').toLowerCase() as ItemType;
    if (!['motorcycle', 'scooter', 'car', 'commercial', 'tractor', 'spare', 'other'].includes(itemType)) fail('Invalid itemType.');
    if (!get('name') || (itemType !== 'spare' && !get('make'))) fail('Name and vehicle make are required.');
    const number = (key: string) => { const raw = get(key); const result = raw ? Number(raw) : 0; if (!Number.isFinite(result) || result < 0) fail(`${key} must be a non-negative number.`); return result; };
    const engine = splitEngineDetails(get('cc'), get('engineType'));
    if (engine.engineType && !/^(PETROL|DIESEL)( ENGINE)?$/.test(engine.engineType)) fail('Engine type must be Petrol or Diesel.');
    const colours = uniqueColours(get('colours').split('|'));
    return { id: crypto.randomUUID(), name: get('name'), itemType, make: itemType === 'spare' ? '' : get('make'), hsCode: get('hsCode'), hsnCode: get('hsnCode'), ...engine,
      engineType: engine.engineType ? (/DIESEL/.test(engine.engineType) ? 'DIESEL ENGINE' : 'PETROL ENGINE') : '', colours,
      defaultNetWeight: number('defaultNetWeight'), defaultGrossWeight: number('defaultGrossWeight'), defaultRate: number('defaultRate'), defaultFreight: number('defaultFreight'), defaultMfgYear: displayMonthYear(get('defaultMfgYear')) };
  });
}

export function mergeCatalogItems(existing: CatalogItem[], imported: CatalogItem[]) {
  const result = existing.map(item => ({ ...item }));
  for (const item of imported) {
    const index = result.findIndex(c => c.itemType === item.itemType && c.name.trim().toLowerCase() === item.name.trim().toLowerCase() && c.make.trim().toLowerCase() === item.make.trim().toLowerCase());
    if (index < 0) result.push(item);
    else { const prior = result[index]; result[index] = { ...item, id: prior.id, colours: uniqueColours([...catalogColours(prior), ...catalogColours(item)]) }; }
  }
  return result;
}
