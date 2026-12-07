import { useState } from 'react';
import { Plus, Pencil, Trash2, Search, Users, X, MapPin } from 'lucide-react';
import { Consignee } from '../types/exportTypes';
import { FormField } from './FormField';

const emptyParty: Consignee = { id: '', name: '', address: '', country: '', buyerName: '', buyerAddress: '' };

function initials(name: string) {
  return name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('').toUpperCase() || 'CO';
}

export function ConsigneesView({ consignees, onSave }: { consignees: Consignee[]; onSave: (parties: Consignee[]) => void }) {
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<Consignee | null>(null);
  const query = search.trim().toLowerCase();
  const filtered = consignees.filter(c => [c.name, c.address, c.buyerName, c.buyerAddress].filter(Boolean).join(' ').toLowerCase().includes(query));

  return <div className="page-content consignees-page">
    <div className="page-heading">
      <div><p className="eyebrow">YOUR DIRECTORY</p><h1>Consignees</h1><p>Keep your customers and delivery details ready for your next invoice.</p></div>
      <button className="primary-button" onClick={() => setDraft({ ...emptyParty })}><Plus size={17} />Add consignee</button>
    </div>
    <section className="surface consignee-directory" aria-label="Saved consignees">
      <div className="table-toolbar">
        <div className="search-field consignee-directory-search">
          <Search size={17} aria-hidden="true" />
          <input aria-label="Search consignees" placeholder="Search company, address, or buyer…" value={search} onChange={e => setSearch(e.target.value)} />
          {search && <button className="search-clear" type="button" aria-label="Clear consignee search" onClick={() => setSearch('')}><X size={15} /></button>}
        </div>
        <span className="directory-count" role="status"><Users size={14} aria-hidden="true" />{query ? filtered.length + ' of ' + consignees.length : consignees.length} {consignees.length === 1 ? 'consignee' : 'consignees'}</span>
      </div>
      {filtered.length > 0 ? <table className="data-table consignee-table">
        <thead><tr><th scope="col">Company / consignee</th><th scope="col">Delivery address</th><th scope="col">Actions</th></tr></thead>
        <tbody>{filtered.map(c => <tr key={c.id}>
          <td><div className="consignee-identity">
            <span className="consignee-avatar" aria-hidden="true">{initials(c.name)}</span>
            <div className="consignee-name"><strong>{c.name}</strong><span>{c.buyerName?.trim() ? 'Buyer: ' + c.buyerName : 'Saved consignee'}</span></div>
          </div></td>
          <td><div className="consignee-address"><MapPin size={15} aria-hidden="true" /><p>{c.address}</p></div></td>
          <td><div className="consignee-actions">
            <button className="consignee-edit-button" type="button" aria-label={'Edit ' + c.name} onClick={() => setDraft({ ...c })}><Pencil size={15} /><span>Edit</span></button>
            <button className="consignee-delete-button" type="button" title="Delete consignee" aria-label={'Delete ' + c.name} onClick={() => { if (confirm('Delete this saved consignee? Existing invoices will keep their consignee details.')) onSave(consignees.filter(p => p.id !== c.id)); }}><Trash2 size={16} /></button>
          </div></td>
        </tr>)}</tbody>
      </table> : <div className="empty-state consignee-empty">
        <span className="directory-empty-icon"><Users size={28} /></span>
        <h3>{consignees.length ? 'No matching consignees' : 'Your customer directory starts here'}</h3>
        <p>{consignees.length ? 'Try another company, address, or buyer name.' : 'Save a consignee once and select it whenever you create an invoice.'}</p>
        <button className="secondary-button" onClick={() => consignees.length ? setSearch('') : setDraft({ ...emptyParty })}>{consignees.length ? 'Clear search' : <><Plus size={16} />Add your first consignee</>}</button>
      </div>}
    </section>
    {draft && <div className="modal-backdrop"><form className="modal-card" role="dialog" aria-modal="true" aria-labelledby="consignee-title" onSubmit={e => {
      e.preventDefault();
      if (!draft.name.trim() || !draft.address.trim()) return;
      const party = { ...draft, id: draft.id || crypto.randomUUID(), name: draft.name.trim(), address: draft.address.trim() };
      onSave(draft.id ? consignees.map(c => c.id === draft.id ? party : c) : [...consignees, party]);
      setDraft(null);
    }}>
      <div className="section-heading"><h2 id="consignee-title">{draft.id ? 'Edit consignee' : 'New consignee'}</h2><button type="button" className="icon-button" aria-label="Close" onClick={() => setDraft(null)}><X size={20} /></button></div>
      <FormField label="Company / consignee name" required value={draft.name} onChange={name => setDraft({ ...draft, name })} />
      <FormField label="Address" required multiline value={draft.address} onChange={address => setDraft({ ...draft, address })} />
      <div className="form-section"><h3>Buyer other than consignee (optional)</h3><p className="muted">Enter the consignee's bank when the bank must appear as the buyer. Leave blank when the consignee is also the buyer.</p><div className="form-grid"><FormField label="Bank / buyer name" value={draft.buyerName || ''} onChange={buyerName => setDraft({ ...draft, buyerName })} /><FormField label="Bank / buyer address" multiline value={draft.buyerAddress || ''} onChange={buyerAddress => setDraft({ ...draft, buyerAddress })} /></div></div>
      <div className="form-actions"><button type="button" className="secondary-button" onClick={() => setDraft(null)}>Cancel</button><button className="primary-button" type="submit">Save consignee</button></div>
    </form></div>}
  </div>;
}
