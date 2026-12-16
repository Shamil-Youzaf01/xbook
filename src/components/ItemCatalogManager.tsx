import { displayMonthYear } from '../utils/monthYear';
import { catalogColours } from '../utils/catalogItems';
import { useQueryValue } from '../app/useQueryValue';
import { PageHeader } from './ui/PageHeader';
import { SearchField } from './ui/SearchField';
import { usePagination } from '../hooks/usePagination';
import { Pagination } from './ui/Pagination';
import { useRef, useState } from 'react';
import { Plus, Package, Pencil, Copy, Trash2 } from 'lucide-react';
import { CatalogItem } from '../types/exportTypes';
import { splitEngineDetails, formatEngineDetails } from '../utils/engineDetails';
import { CATALOG_CSV_TEMPLATE, parseCatalogCsv, mergeCatalogItems } from '../utils/catalogCsv';
import { CatalogItemModal, EMPTY_CATALOG_ITEM } from './CatalogItemModal';

export function ItemCatalogManager({ catalog, onUpdateCatalog }: { catalog: CatalogItem[]; onUpdateCatalog: (items: CatalogItem[]) => void }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [imported, setImported] = useState<CatalogItem[] | null>(null);
  const [importError, setImportError] = useState('');
  const [search, setSearch] = useQueryValue('itemsSearch', '', 'itemsPage');
  const [filter, setFilter] = useQueryValue('itemsType', 'all', 'itemsPage');
  const [draft, setDraft] = useState<CatalogItem | null>(null);
  const filtered = catalog.filter(item => `${item.make} ${item.name} ${item.hsnCode} ${item.hsCode || ""}`.toLowerCase().includes(search.toLowerCase()) && (filter === 'all' || (filter === 'vehicles' ? item.itemType !== 'spare' : item.itemType === 'spare')));
  filtered.sort((a, b) => a.name.localeCompare(b.name));
  const pagination = usePagination(filtered, 'itemsPage');
  return <div className="page-content">
    <PageHeader title="Items" description="Saved vehicles, spare parts and their invoice defaults." actions={<div className="catalog-tools"><button className="secondary-button" onClick={() => { const url = URL.createObjectURL(new Blob([CATALOG_CSV_TEMPLATE], { type: 'text/csv;charset=utf-8' })); const a = document.createElement('a'); a.href = url; a.download = 'xbook-items-template.csv'; a.click(); URL.revokeObjectURL(url); }}>CSV template</button><button className="secondary-button" onClick={() => fileInput.current?.click()}>Import CSV</button><input ref={fileInput} hidden type="file" accept=".csv,text/csv" aria-label="Import catalog CSV" onChange={async e => { const file = e.target.files?.[0]; e.target.value = ''; if (!file) return; setImportError(''); try { if (file.size > 5 * 1024 * 1024) throw new Error('CSV must be smaller than 5 MB.'); setImported(parseCatalogCsv(await file.text())); } catch (error) { setImportError(error instanceof Error ? error.message : 'Could not read CSV.'); } }} /><button className="primary-button" onClick={() => setDraft({ ...EMPTY_CATALOG_ITEM })}><Plus size={17} />Add item</button></div>} />
    {importError && <p className="info-panel" role="alert">{importError}</p>}
    <div className="surface"><div className="table-toolbar"><SearchField label="Search items" placeholder="Search name, make, HS, or HSN?" value={search} onChange={setSearch} /><div className="filter-tabs">{([{ id: 'all', label: 'All items' }, { id: 'vehicles', label: 'Vehicles' }, { id: 'spares', label: 'Spare parts' }] as const).map(tab => <button key={tab.id} aria-pressed={filter === tab.id} className={filter === tab.id ? 'active' : ''} onClick={() => setFilter(tab.id)}>{tab.label}</button>)}</div></div>
      <div className="catalog-table-wrap"><table className="data-table catalog-table" aria-label="Saved items"><thead><tr><th>Item / model</th><th>Type / codes</th><th>Net / gross (kg)</th><th>Default rate</th><th>Freight</th><th>Actions</th></tr></thead><tbody>{pagination.rows.map(item => <tr key={item.id}><td><strong className="font-semibold">{item.name}</strong><p className="muted mt-1">{[formatEngineDetails(item.cc, item.engineType), catalogColours(item).join(', ')].filter(Boolean).join(' · ')}</p></td><td><span className="capitalize">{item.itemType}</span><p className="muted mt-1">HS: {item.hsCode || '-'} / HSN (India): {item.hsnCode || '-'}</p></td><td className="tabular-nums" data-label="Net / gross (kg)">{item.defaultNetWeight} / {item.defaultGrossWeight}</td><td className="tabular-nums font-semibold" data-label="Default rate">{item.defaultRate.toFixed(2)}</td><td className="tabular-nums" data-label="Freight">{item.defaultFreight.toFixed(2)}</td><td><div className="row-actions"><button title="Edit item" aria-label={`Edit ${item.name}`} onClick={() => setDraft({ ...item, defaultMfgYear: displayMonthYear(item.defaultMfgYear), ...splitEngineDetails(item.cc, item.engineType) })}><Pencil size={16} /></button><button title="Duplicate item" aria-label={`Duplicate ${item.name}`} onClick={() => onUpdateCatalog([...catalog, { ...item, id: crypto.randomUUID() }])}><Copy size={16} /></button><button title="Delete item" aria-label={`Delete ${item.name}`} onClick={() => { if (confirm('Delete this saved item? Existing invoices will keep their line items.')) onUpdateCatalog(catalog.filter(c => c.id !== item.id)); }}><Trash2 size={16} /></button></div></td></tr>)}</tbody></table></div>
      <Pagination {...pagination} />
      {!filtered.length && <div className="empty-state"><Package size={32} /><h3>No items found</h3><p>Add your vehicle models and spare parts or try another search.</p></div>}
    </div><p className="muted mt-4">Default rates are copied into the invoice’s currency. Enter unique chassis and engine numbers within the invoice.</p>
    {imported && <div className="modal-backdrop"><section className="modal-card" role="dialog" aria-modal="true" aria-label="Review CSV import"><h2>Import {imported.length} items</h2><p className="muted">Matching names, types, and makes will update existing products. Colour variants are combined. Invoice lines keep their current values.</p><div className="catalog-picker">{imported.map(item => <div key={item.id} className="import-preview-row">{item.name}<span className="muted">{item.itemType} ? {item.defaultRate.toFixed(2)}</span></div>)}</div><div className="form-actions"><button className="secondary-button" onClick={() => setImported(null)}>Cancel</button><button className="primary-button" onClick={() => { onUpdateCatalog(mergeCatalogItems(catalog, imported)); setImported(null); }}>Import items</button></div></section></div>}
    {draft && <CatalogItemModal draft={draft} title={draft.id ? 'Edit item' : 'New item'} onChange={setDraft} onClose={() => setDraft(null)} onSave={item => { onUpdateCatalog(draft.id ? catalog.map(c => c.id === draft.id ? item : c) : [...catalog, item]); setDraft(null); }} />}
  </div>;
}
