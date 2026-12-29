import { ExportCase, ExportItem, isVehicleItem } from '../types/exportTypes';

export interface CaseSummary {
  vehicleCount: number;
  spareCount: number;
  totalBoxes: number;
  totalUnits: number;
  totalNetWeight: number;
  totalGrossWeight: number;
  fobAmount: number;
  totalFreight: number;
  lineTotal: number;
  roundOff: number;
  cnfTotal: number;
  unitSummaryText: string; // e.g. "8 BIKES & 92 BOXES"
}

// Freight is the total for this line, not a per-unit charge. Derive amounts
// from the editable fields so older saved goods-only amounts also display correctly.
export function calculateItemAmounts(item: ExportItem) {
  const fobAmount = Math.round((Number(item.units) || 0) * (Number(item.unitRate) || 0) * 100) / 100;
  const freight = Math.round((Number(item.freight) || 0) * 100) / 100;
  return { fobAmount, freight, amount: Math.round((fobAmount + freight) * 100) / 100 };
}

export function isValidFreightTotal(total: number): boolean {
  return Number.isFinite(total) && total >= 0 && Number.isSafeInteger(Math.round(total * 100));
}

// Allocate whole cents by FOB share, then distribute the residual cents by
// largest remainder. Equal remainders use stable line IDs.
export function allocateFreight(items: ExportItem[], total: number): ExportItem[] {
  const weights = items.map(item => Math.round(calculateItemAmounts(item).fobAmount * 100));
  const valid = isValidFreightTotal(total) && weights.every(weight => Number.isSafeInteger(weight) && weight >= 0);
  const totalWeight = valid ? weights.reduce((sum, weight) => sum + BigInt(weight), 0n) : 0n;
  const allocations = items.map((item, index) => {
    const numerator = totalWeight > 0n ? BigInt(Math.round(total * 100)) * BigInt(weights[index]) : 0n;
    return { index, id: item.id, cents: totalWeight > 0n ? numerator / totalWeight : 0n,
      remainder: totalWeight > 0n ? numerator % totalWeight : 0n };
  });
  if (totalWeight > 0n) {
    const remaining = Number(BigInt(Math.round(total * 100)) - allocations.reduce((sum, line) => sum + line.cents, 0n));
    const ranked = [...allocations].sort((a, b) => a.remainder === b.remainder
      ? a.id.localeCompare(b.id) : a.remainder > b.remainder ? -1 : 1);
    for (const line of ranked.slice(0, remaining)) line.cents++;
  }
  return items.map((item, index) => ({
    ...item,
    freight: Number(allocations[index].cents) / 100,
    amount: calculateItemAmounts(item).fobAmount,
    missingFields: item.missingFields?.filter(field => field !== 'freight'),
  }));
}

export function calculateItemWeights(item: ExportItem) {
  const quantity = Number(item.units) || 0;
  return {
    netWeight: Math.round((Number(item.netWeight) || 0) * quantity * 1000) / 1000,
    grossWeight: Math.round((Number(item.grossWeight) || 0) * quantity * 1000) / 1000,
  };
}

export function calculatePerKgRate(item: ExportItem): number | undefined {
  const { netWeight } = calculateItemWeights(item);
  if (!Number.isFinite(netWeight) || netWeight <= 0) return undefined;
  const rate = calculateItemAmounts(item).fobAmount / netWeight;
  return Number.isFinite(rate) ? rate : undefined;
}

export function calculateCaseSummary(exportCase: ExportCase): CaseSummary {
  let vehicleCount = 0;
  let spareCount = 0;
  let totalBoxes = 0;
  let totalUnits = 0;
  let totalNetWeight = 0;
  let totalGrossWeight = 0;
  let fobAmount = 0;
  let totalFreight = 0;

  for (const item of exportCase.items) {
    if (isVehicleItem(item)) {
      vehicleCount += item.units;
    } else {
      spareCount += 1;
      totalBoxes += item.boxCount || 0;
    }
    totalUnits += item.units;
    const weights = calculateItemWeights(item);
    totalNetWeight += weights.netWeight;
    totalGrossWeight += weights.grossWeight;
    const amounts = calculateItemAmounts(item);
    fobAmount += amounts.fobAmount;
    totalFreight += amounts.freight;
  }

  const roundOff = exportCase.roundOff !== undefined ? exportCase.roundOff : 0;
  const cnfTotal = Math.round((fobAmount + totalFreight + roundOff) * 100) / 100;

  let unitSummaryText = '';
  if (vehicleCount > 0 && totalBoxes > 0) {
    unitSummaryText = `${vehicleCount} BIKES & ${totalBoxes} BOXES`;
  } else if (vehicleCount > 0) {
    unitSummaryText = `${vehicleCount} VEHICLES`;
  } else {
    unitSummaryText = `${totalBoxes} BOXES`;
  }

  return {
    vehicleCount,
    spareCount,
    totalBoxes,
    totalUnits,
    totalNetWeight: Math.round(totalNetWeight * 1000) / 1000,
    totalGrossWeight: Math.round(totalGrossWeight * 1000) / 1000,
    fobAmount: Math.round(fobAmount * 100) / 100,
    totalFreight: Math.round(totalFreight * 100) / 100,
    lineTotal: Math.round((fobAmount + totalFreight) * 100) / 100,
    roundOff,
    cnfTotal,
    unitSummaryText,
  };
}

export function formatCurrency(amount: number, symbol = '$'): string {
  return `${symbol}${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatWeight(weight: number): string {
  return weight.toLocaleString('en-US', {
    minimumFractionDigits: weight % 1 !== 0 ? 3 : 0,
    maximumFractionDigits: 3,
  });
}
