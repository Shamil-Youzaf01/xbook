import { CatalogItem, ExportItem, isVehicleItem } from '../types/exportTypes';

// Legacy lines have no catalog ID: only use an unambiguous name/type/make match.
export function refreshCatalogCodes(items: ExportItem[], catalog: CatalogItem[]): ExportItem[] {
  const normalized = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');
  return items.map(item => {
    const matches = item.catalogId
      ? catalog.filter(product => product.id === item.catalogId)
      : catalog.filter(product => product.itemType === item.itemType
        && normalized(product.name) === normalized(isVehicleItem(item) ? item.modelName : item.description)
        && (!isVehicleItem(item) || normalized(product.make) === normalized(item.make)));
    if (matches.length !== 1) return item;
    const product = matches[0];
    const hsCode = product.hsCode || '';
    const hsnCode = product.hsnCode || '';
    if ((item.hsCode || '') === hsCode && item.hsnCode === hsnCode) return item;
    return { ...item, catalogId: product.id, hsCode, hsnCode,
      missingFields: item.missingFields?.filter(field => !['hsCode', 'hsnCode'].includes(field)),
      fieldSources: { ...item.fieldSources, hsCode: 'catalog', hsnCode: 'catalog' } };
  });
}
