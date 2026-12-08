import { useState } from 'react';
import { X, ArrowRight, Search, UserPlus, Check } from 'lucide-react';
import { Consignee } from '../types/exportTypes';

export function CreateCaseModal({ consignees, invoiceNo, onClose, onCreate, onManageConsignees, onAddConsignee }: {
  consignees: Consignee[]; invoiceNo: string; onClose: () => void;
  onAddConsignee: (consignee: Consignee) => void;
  onCreate: (consignee: Consignee) => void; onManageConsignees: () => void;
}) {
  const [consigneeId, setConsigneeId] = useState('');
  const [search, setSearch] = useState('');
  const [newCustomer, setNewCustomer] = useState(false);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const consignee = consignees.find(c => c.id === consigneeId);
  const query = search.trim().toLowerCase();
  const matches = query ? consignees.filter(c => `${c.name} ${c.address}`.toLowerCase().includes(query)) : [];
  return <div className="modal-backdrop"><form className="modal-card" role="dialog" aria-modal="true" aria-labelledby="create-invoice-title" onSubmit={e => { e.preventDefault(); if (newCustomer && name.trim() && address.trim()) { const party = { id: crypto.randomUUID(), name: name.trim(), address: address.trim(), country: '' }; onAddConsignee(party); onCreate(party); } else if (consignee) onCreate(consignee); }}>
    <div className="section-heading"><div><p className="eyebrow">NEW INVOICE</p><h2 id="create-invoice-title">Create an invoice</h2></div><button type="button" className="icon-button" aria-label="Close" onClick={onClose}><X size={20} /></button></div>
    <p className="muted">{invoiceNo} · Starts as a proforma invoice</p>
    <button type="button" className="text-button" onClick={() => setNewCustomer(!newCustomer)}>{newCustomer ? 'Choose a saved consignee' : '+ Add a new consignee here'}</button>
    {newCustomer && <div className="form-grid"><label className="field"><span>New consignee name</span><input required value={name} onChange={event => setName(event.target.value)} /></label><label className="field"><span>New consignee address</span><textarea required value={address} onChange={event => setAddress(event.target.value)} /></label></div>}
    <div className="field"><span>Search saved consignees *</span><div className="search-field consignee-search"><Search size={17} /><input autoFocus aria-label="Search saved consignees" placeholder="Search name or address..." value={search} onChange={e => { setSearch(e.target.value); setConsigneeId(''); }} /></div></div>
    {query && !consignee && matches.length > 0 && <div className="consignee-search-results" role="listbox" aria-label="Matching consignees">{matches.map(c => <button type="button" role="option" aria-selected={c.id === consigneeId} className={c.id === consigneeId ? 'active' : ''} key={c.id} onClick={() => { setConsigneeId(c.id); setSearch(c.name); }}><div><strong>{c.name}</strong><p>{c.address}</p></div>{c.id === consigneeId && <Check size={18} />}</button>)}</div>}
    {(!consignees.length || (query && !consignee && !matches.length)) && <div className="empty-state compact"><UserPlus size={26} /><h3>{consignees.length ? 'No matching consignees' : 'No saved consignees'}</h3><p>{consignees.length ? 'Try a different search.' : 'Add a consignee before creating an invoice.'}</p><button type="button" className="secondary-button" onClick={onManageConsignees}>{consignees.length ? 'Manage consignees' : 'Add consignee'}</button></div>}
    {consignee && <div className="info-panel selected-consignee"><strong>Selected: {consignee.name}</strong><p className="whitespace-pre-line">{consignee.address}</p></div>}
    <p className="muted">Company details and invoice defaults are filled from your settings. Add line items on the next screen.</p>
    <div className="form-actions"><button type="button" className="secondary-button" onClick={onManageConsignees}>{consignees.length ? 'Manage consignees' : 'Add a consignee first'}</button><button className="primary-button" type="submit" disabled={newCustomer ? !name.trim() || !address.trim() : !consignee}>Create invoice<ArrowRight size={16} /></button></div>
  </form></div>;
}
