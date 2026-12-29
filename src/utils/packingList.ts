import { isVehicleItem, type ExportCase } from '../types/exportTypes';
import { calculateItemWeights } from './calculations';

export type PackingListData = NonNullable<ExportCase['packingList']>;

export function packingListRows(invoice: ExportCase, data = invoice.packingList ?? {}) {
  return invoice.items.map((item, index) => {
    const vehicle = isVehicleItem(item);
    const serial = index + 1;
    const edit = data[item.id];
    const weights = calculateItemWeights(item);
    const packages = vehicle ? item.units : edit?.packages ?? item.boxCount ?? 0;
    const defaultCarton = packages === 1 ? String(serial) : packages > 1 ? `${serial}-1 TO ${serial}-${packages}` : '';
    return {
      id: item.id, serial, vehicle, packages, quantity: item.units,
      carton: vehicle ? '' : edit?.carton?.trim() || defaultCarton,
      description: vehicle ? item.modelName : item.description,
      grossWeight: edit?.grossWeight ?? weights.grossWeight,
      netWeight: edit?.netWeight ?? weights.netWeight,
    };
  });
}

export function packingListIssues(rows: ReturnType<typeof packingListRows>) {
  if (!rows.length) return ['Add at least one invoice item.'];
  return rows.flatMap(row => {
    const issues: string[] = [];
    if (!Number.isSafeInteger(row.packages) || row.packages < 0) issues.push(`Line ${row.serial}: enter a whole package count of zero or more.`);
    if (![row.grossWeight, row.netWeight].every(weight => Number.isFinite(weight) && weight >= 0)) {
      issues.push(`Line ${row.serial}: enter valid non-negative weights.`);
    } else if (row.grossWeight < row.netWeight) {
      issues.push(`Line ${row.serial}: gross weight cannot be lower than net weight.`);
    }
    return issues;
  });
}
