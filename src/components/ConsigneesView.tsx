import { useState } from 'react';
import { Plus, Pencil, Trash2, Search, Users, X } from 'lucide-react';
import { Consignee } from '../types/exportTypes';
import { FormField } from './FormField';

const emptyParty: Consignee = { id: '', name: '', address: '', country: '', phone: '', email: '', buyerName: '', buyerAddress: '' };

export function ConsigneesView({ consignees, onSave }: { consignees: Consignee[]; onSave: (parties: Consignee[]) => void }) {
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<Consignee | null>(null);
  const filtered = consignees.filter(c => `${c.name} ${c.address}`.toLowerCase().includes(search.toLowerCase()));
  return <div className="page-content">
    <div className="page-heading"><div><p className="eyebrow">YOUR DIRECTORY</p><h1>Consignees</h1><p>Save your customers once. Select them when creating an invoice.</p></div><button className="primary-button" onClick={() => setDraft({ ...emptyParty })}><Plus size={17} />Add consignee</button></div>
    <div className="surface"><div className="table-toolbar"><div className="search-field"><Search size={17} /><input aria-label="Search consignees" placeholder="Search name or destination…" value={search} onChange={e => setSearch(e.target.value)} /></div><span className="muted">{consignees.length} saved consignees</span></div>
      <div className="overflow-x-auto"><table className="data-table"><thead><tr><th>Consignee</th><th>Address</th><th>Contact</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{filtered.map(c => <tr key={c.id}><td className="font-semibold">{c.name}</td><td className="max-w-xs whitespace-pre-line">{c.address}</td><td>{c.email || c.phone || '—'}</td><td><div className="row-actions"><button aria-label={`Edit ${c.name}`} onClick={() => setDraft({ ...c })}><Pencil size={16} /></button><button aria-label={`Delete ${c.name}`} onClick={() => { if (confirm('Delete this saved consignee? Existing invoices will keep their consignee details.')) onSave(consignees.filter(p => p.id !== c.id)); }}><Trash2 size={16} /></button></div></td></tr>)}</tbody></table></div>
      {!filtered.length && <div className="empty-state"><Users size={30} /><h3>No consignees found</h3><p>Add a consignee or try another search.</p></div>}
    </div>
    {draft && <div className="modal-backdrop"><form className="modal-card" role="dialog" aria-modal="true" aria-labelledby="consignee-title" onSubmit={e => { e.preventDefault(); if (!draft.name.trim() || !draft.address.trim()) return; const party = { ...draft, id: draft.id || crypto.randomUUID(), name: draft.name.trim(), address: draft.address.trim() }; onSave(draft.id ? consignees.map(c => c.id === draft.id ? party : c) : [...consignees, party]); setDraft(null); }}>
      <div className="section-heading"><h2 id="consignee-title">{draft.id ? 'Edit consignee' : 'New consignee'}</h2><button type="button" className="icon-button" aria-label="Close" onClick={() => setDraft(null)}><X size={20} /></button></div>
      <FormField label="Company / consignee name" required value={draft.name} onChange={name => setDraft({ ...draft, name })} />
      <FormField label="Address" required multiline value={draft.address} onChange={address => setDraft({ ...draft, address })} />
      <div className="form-grid"><FormField label="Phone" value={draft.phone || ''} onChange={phone => setDraft({ ...draft, phone })} /><FormField label="Email" type="email" value={draft.email || ''} onChange={email => setDraft({ ...draft, email })} /></div>
      <div className="form-section"><h3>Buyer other than consignee</h3><p className="muted">Enter the consignee's bank when the bank must appear as the buyer. Leave blank when the consignee is also the buyer.</p><div className="form-grid"><FormField label="Bank / buyer name" value={draft.buyerName || ''} onChange={buyerName => setDraft({ ...draft, buyerName })} /><FormField label="Bank / buyer address" multiline value={draft.buyerAddress || ''} onChange={buyerAddress => setDraft({ ...draft, buyerAddress })} /></div></div>
      <div className="form-actions"><button type="button" className="secondary-button" onClick={() => setDraft(null)}>Cancel</button><button className="primary-button" type="submit">Save consignee</button></div>
    </form></div>}
  </div>;
}
