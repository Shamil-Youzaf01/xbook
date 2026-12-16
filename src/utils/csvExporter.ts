import { displayMonthYear } from './monthYear';
import { ExportCase, isVehicleItem } from '../types/exportTypes';
import { calculateItemAmounts } from './calculations';

export function exportCaseToCSV(exportCase: ExportCase): void {
  const headers = [
    'SL_NO',
    'ITEM_TYPE',
    'DESCRIPTION',
    'MAKE',
    'MODEL',
    'CHASSIS_NO_VIN',
    'ENGINE_NO',
    'MFG_MONTH_YEAR',
    'COLOUR',
    'CC_CAPACITY',
    'HS_CODE',
    'HSN_CODE',
    'QUANTITY_UNITS',
    'BOX_COUNT',
    'NET_WEIGHT_KG',
    'GROSS_WEIGHT_KG',
    'UNIT_RATE_USD',
    'FREIGHT_USD',
    'TOTAL_AMOUNT_USD',
  ];

  const rows = exportCase.items.map((item, index) => {
    const isVeh = isVehicleItem(item);
    return [
      index + 1,
      item.itemType,
      isVeh ? `"${item.modelName}"` : `"${item.description.replace(/"/g, '""')}"`,
      isVeh ? `"${item.make}"` : '',
      isVeh ? `"${item.modelName}"` : '',
      isVeh ? `"${item.chassisNo}"` : '',
      isVeh ? `"${item.engineNo}"` : '',
      isVeh ? displayMonthYear(item.manufacturingMonthYear) : '',
      isVeh ? `"${item.colour}"` : '',
      isVeh ? `"${item.cc}"` : '',
      item.hsCode || '',
      item.hsnCode,
      item.units,
      isVeh ? 0 : item.boxCount,
      item.netWeight,
      item.grossWeight,
      item.unitRate,
      item.freight,
      calculateItemAmounts(item).amount,
    ];
  });

  const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute(
    'download',
    `${exportCase.commercialInvoiceNo}_CARGO_MANIFEST.csv`
  );
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
