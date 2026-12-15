import { isVehicleItem, type CatalogItem, type ExportItem } from '../types/exportTypes';

export function findCatalogItem(item: ExportItem, catalog: CatalogItem[]): CatalogItem | undefined {
  if (item.catalogId) return catalog.find(product => product.id === item.catalogId);
  const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');
  const name = normalize(isVehicleItem(item) ? item.modelName : item.description);
  const matches = catalog.filter(product => product.itemType === item.itemType
    && normalize(product.name) === name
    && (!isVehicleItem(item) || normalize(product.make) === normalize(item.make)));
  return matches.length === 1 ? matches[0] : undefined;
}

export function uniqueColours(colours: string[]): string[] {
  const seen = new Set<string>();
  return colours.map(colour => colour.trim()).filter(colour => {
    const key = colour.toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function catalogColours(item?: CatalogItem): string[] {
  return uniqueColours([...(item?.colours ?? []), item?.defaultColour ?? '']);
}
