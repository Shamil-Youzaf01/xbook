const CASES_KEY = 'autoexport_multi_cases_registry_v2';
const ARRAY_KEYS = new Set([CASES_KEY, 'autoexport_master_item_catalog_v1', 'autoexport_consignees_v1']);
const OBJECT_KEYS = new Set(['autoexport_company_v1', 'autoexport_settings_v1']);

export function validateStoredValue(key: string, value: unknown) {
  if (ARRAY_KEYS.has(key) && !Array.isArray(value)) return 'Stored value must be an array.';
  if (OBJECT_KEYS.has(key) && (!value || typeof value !== 'object' || Array.isArray(value))) return 'Stored value must be an object.';
  if (key !== CASES_KEY || !Array.isArray(value)) return null;
  const ids = new Set<string>(); const stages = new Map<string, Set<string>>();
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') return 'Every invoice record must be an object.';
    const record = entry as Record<string, unknown>;
    if (typeof record.id !== 'string' || !record.id || ids.has(record.id)) return 'Invoice IDs must be present and unique.';
    ids.add(record.id);
    if (!['PROFORMA', 'CUSTOMS', 'FINAL'].includes(String(record.stage))) return 'An invoice has an invalid document stage.';
    if (!Array.isArray(record.items) || !Array.isArray(record.auditLog)) return 'An invoice has invalid items or activity data.';
    if (record.sectionHeadings !== undefined && (!Array.isArray(record.sectionHeadings) ||
      record.sectionHeadings.some(heading => !heading || typeof heading.id !== 'string' ||
        typeof heading.title !== 'string' || !heading.title.trim() || heading.title.length > 120 ||
        (heading.beforeItemId !== undefined && typeof heading.beforeItemId !== 'string')))) {
      return 'An invoice has invalid section headings.';
    }
    const freight = record.allocatedFreightTotal;
    const packingList = record.packingList;
    if (packingList !== undefined && (!packingList || typeof packingList !== 'object' || Array.isArray(packingList) ||
      Object.values(packingList).some(row => !row || typeof row !== 'object' || Array.isArray(row) ||
        ['packages', 'grossWeight', 'netWeight'].some(key => row[key] !== undefined && (
          typeof row[key] !== 'number' || !Number.isFinite(row[key]) || row[key] < 0 ||
          (key === 'packages' && !Number.isSafeInteger(row[key]))
        )) || (row.carton !== undefined && (typeof row.carton !== 'string' || row.carton.length > 80))))) {
      return 'An invoice has invalid Packing List details.';
    }
    if (freight !== undefined && (typeof freight !== 'number' || !Number.isFinite(freight) || freight < 0 || !Number.isSafeInteger(Math.round(freight * 100)))) return 'An invoice has an invalid total freight amount.';
    const workflow = String(record.workflowId || record.id); const workflowStages = stages.get(workflow) || new Set<string>();
    if (workflowStages.has(String(record.stage))) return `Workflow ${workflow} contains more than one ${record.stage} document.`;
    workflowStages.add(String(record.stage)); stages.set(workflow, workflowStages);
  }
  return null;
}
