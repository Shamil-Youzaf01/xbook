import { findCatalogItem } from './catalogItems';
import { CatalogItem, ExportItem } from '../types/exportTypes';

export function refreshCatalogCodes(items: ExportItem[], catalog: CatalogItem[]): ExportItem[] {
  return items.map(item => {
    const product = findCatalogItem(item, catalog);
    if (!product) return item;
    const hsCode = product.hsCode || '';
    const hsnCode = product.hsnCode || '';
    if ((item.hsCode || '') === hsCode && item.hsnCode === hsnCode) return item;
    return { ...item, catalogId: product.id, hsCode, hsnCode,
      missingFields: item.missingFields?.filter(field => !['hsCode', 'hsnCode'].includes(field)),
      fieldSources: { ...item.fieldSources, hsCode: 'catalog', hsnCode: 'catalog' } };
  });
}
