import { useState } from 'react';
import { Plus, Search, Package, Pencil, Copy, Trash2 } from 'lucide-react';
import { CatalogItem } from '../types/exportTypes';
import { splitEngineDetails, formatEngineDetails } from '../utils/engineDetails';
import { CatalogItemModal, EMPTY_CATALOG_ITEM } from './CatalogItemModal';

export function ItemCatalogManager({ catalog, onUpdateCatalog }: { catalog: CatalogItem[]; onUpdateCatalog: (items: CatalogItem[]) => void }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'vehicles' | 'spares'>('all');
  const [draft, setDraft] = useState<CatalogItem | null>(null);
  const filtered = catalog.filter(item => `${item.make} ${item.name} ${item.hsnCode}`.toLowerCase().includes(search.toLowerCase()) && (filter === 'all' || (filter === 'vehicles' ? item.itemType !== 'spare' : item.itemType === 'spare')));
  return <div className="page-content">
    <div className="page-heading"><div><p className="eyebrow">YOUR CATALOG</p><h1>Items</h1><p>Save reusable vehicles and spare parts. Add them to an invoice when you need them.</p></div><button className="primary-button" onClick={() => setDraft({ ...EMPTY_CATALOG_ITEM })}><Plus size={17} />Add item</button></div>
    <div className="surface"><div className="table-toolbar"><div className="search-field"><Search size={17} /><input aria-label="Search items" placeholder="Search name, make, or HSN…" value={search} onChange={e => setSearch(e.target.value)} /></div><div className="filter-tabs">{([{ id: 'all', label: 'All items' }, { id: 'vehicles', label: 'Vehicles' }, { id: 'spares', label: 'Spare parts' }] as const).map(tab => <button key={tab.id} className={filter === tab.id ? 'active' : ''} onClick={() => setFilter(tab.id)}>{tab.label}</button>)}</div></div>
      <div className="overflow-x-auto"><table className="data-table"><thead><tr><th>Item / model</th><th>Make</th><th>Type / HSN</th><th>Net / gross (kg)</th><th>Default rate</th><th>Freight</th><th>Actions</th></tr></thead><tbody>{filtered.map(item => <tr key={item.id}><td><strong className="font-semibold">{item.name}</strong><p className="muted mt-1">{[formatEngineDetails(item.cc, item.engineType), item.defaultColour].filter(Boolean).join(' · ')}</p></td><td>{item.make}</td><td><span className="capitalize">{item.itemType}</span><p className="muted mt-1">{item.hsnCode}</p></td><td className="tabular-nums">{item.defaultNetWeight} / {item.defaultGrossWeight}</td><td className="tabular-nums font-semibold">{item.defaultRate.toFixed(2)}</td><td className="tabular-nums">{item.defaultFreight.toFixed(2)}</td><td><div className="row-actions"><button title="Edit item" aria-label={`Edit ${item.name}`} onClick={() => setDraft({ ...item, ...splitEngineDetails(item.cc, item.engineType) })}><Pencil size={16} /></button><button title="Duplicate item" aria-label={`Duplicate ${item.name}`} onClick={() => onUpdateCatalog([...catalog, { ...item, id: crypto.randomUUID() }])}><Copy size={16} /></button><button title="Delete item" aria-label={`Delete ${item.name}`} onClick={() => { if (confirm('Delete this saved item? Existing invoices will keep their line items.')) onUpdateCatalog(catalog.filter(c => c.id !== item.id)); }}><Trash2 size={16} /></button></div></td></tr>)}</tbody></table></div>
      {!filtered.length && <div className="empty-state"><Package size={32} /><h3>No items found</h3><p>Add your vehicle models and spare parts or try another search.</p></div>}
    </div><p className="muted mt-4">Default rates are copied into the invoice’s currency. Enter unique chassis and engine numbers within the invoice.</p>
    {draft && <CatalogItemModal draft={draft} title={draft.id ? 'Edit item' : 'New item'} onChange={setDraft} onClose={() => setDraft(null)} onSave={item => { onUpdateCatalog(draft.id ? catalog.map(c => c.id === draft.id ? item : c) : [...catalog, item]); setDraft(null); }} />}
  </div>;
}
