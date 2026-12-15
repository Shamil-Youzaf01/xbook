import { useState } from 'react';
import { ArrowRight, Check, Search, UserPlus, X } from 'lucide-react';
import type { Consignee } from '../types/exportTypes';
import { FormField } from './FormField';

export function CreateCaseModal({ consignees, invoiceNo, onClose, onCreate, onAddConsignee }: {
  consignees: Consignee[]; invoiceNo: string; onClose: () => void;
  onAddConsignee: (consignee: Consignee) => void;
  onCreate: (consignee: Consignee) => void;
}) {
  const [consignee, setConsignee] = useState<Consignee>();
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(!consignees.length);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const query = search.trim().toLowerCase();
  const matches = consignees.filter(party => `${party.name} ${party.address}`.toLowerCase().includes(query));

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (adding) {
      if (!name.trim() || !address.trim()) return;
      const party = { id: crypto.randomUUID(), name: name.trim(), address: address.trim(), country: '' };
      onAddConsignee(party);
      onCreate(party);
    } else if (consignee) {
      onCreate(consignee);
    }
  }

  return <div className="modal-backdrop">
    <form className="modal-card create-invoice-dialog" role="dialog" aria-modal="true"
      aria-labelledby="create-invoice-title" onSubmit={submit}>
      <header className="section-heading">
        <div><h2 id="create-invoice-title">Create proforma invoice</h2><p className="muted">Invoice {invoiceNo}</p></div>
        <button type="button" className="icon-button" aria-label="Close" onClick={onClose}><X size={20} /></button>
      </header>
      <div className="create-invoice-body">
        {!adding && <div className="field">
          <label htmlFor="invoice-consignee-search">Consignee</label>
          <div className="search-field consignee-search">
            <Search size={17} aria-hidden="true" />
            <input id="invoice-consignee-search" aria-label="Search saved consignees" placeholder="Search by name or address"
              autoComplete="off" value={search} onChange={event => { setSearch(event.target.value); setConsignee(undefined); }} />
          </div>
          {consignee ? <div className="selected-consignee">
            <Check size={18} aria-hidden="true" />
            <div><strong>{consignee.name}</strong><p>{consignee.address}</p></div>
            <button type="button" className="text-button" onClick={() => { setConsignee(undefined); setSearch(''); }}>Change</button>
          </div> : matches.length ? <div className="consignee-search-results" role="group" aria-label="Saved consignees">
            {matches.map(party => <button type="button" key={party.id} onClick={() => { setConsignee(party); setSearch(party.name); }}>
              <div><strong>{party.name}</strong><p>{party.address}</p></div>
            </button>)}
          </div> : <p className="muted" role="status">No matching consignees.</p>}
        </div>}
        {adding && <div className="create-invoice-party">
          <FormField label="New consignee name" required value={name} onChange={setName} />
          <FormField label="New consignee address" multiline required value={address} onChange={setAddress} />
        </div>}
        {consignees.length > 0 && <button type="button" className="text-button create-invoice-switch" onClick={() => setAdding(!adding)}>
          {adding ? 'Choose a saved consignee' : <><UserPlus size={16} />Add new consignee</>}
        </button>}
      </div>
      <footer className="form-actions">
        <button type="button" className="secondary-button" onClick={onClose}>Cancel</button>
        <button type="submit" className="primary-button" disabled={adding ? !name.trim() || !address.trim() : !consignee}>
          Create invoice<ArrowRight size={16} />
        </button>
      </footer>
    </form>
  </div>;
}
