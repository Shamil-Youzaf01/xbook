import { useRef, useState } from 'react';
import { Plus, Search, FileText, ArrowUpRight, Copy, Trash2 } from 'lucide-react';
import { ExportCase } from '../types/exportTypes';
import { calculateCaseSummary, formatCurrency } from '../utils/calculations';

export function CasesListView({ cases, onSelectCase, onCreate, onClone, onDelete }: { cases: ExportCase[]; onSelectCase: (id: string) => void; onCreate: () => void; onClone: (id: string) => void; onDelete: (id: string) => void }) {
  const [search, setSearch] = useState('');
  const [revealedId, setRevealedId] = useState<string | null>(null);
  const dragStart = useRef<{ id: string; x: number } | null>(null);
  const proformas = cases.filter(invoice => invoice.stage === 'PROFORMA');
  const filtered = proformas.filter(proforma => {
    const workflow = cases.filter(document => (document.workflowId || document.id) === (proforma.workflowId || proforma.id));
    return `${workflow.map(document => `${document.commercialInvoiceNo} ${document.proformaNo}`).join(' ')} ${proforma.parties.consignee.name}`.toLowerCase().includes(search.toLowerCase());
  });
  return <div className="page-content invoices-page"><div className="page-heading"><div><p className="eyebrow">EXPORT DOCUMENTATION</p><h1>Invoices</h1><p>Create, manage, and print your export invoices in one place.</p></div><button className="primary-button" onClick={onCreate}><Plus size={18} />Create invoice</button></div>
    <section className="surface"><div className="table-toolbar"><div className="search-field"><Search size={17} /><input aria-label="Search invoices" placeholder="Search proforma, commercial invoice, or consignee…" value={search} onChange={e => setSearch(e.target.value)} /></div></div>
      <div className="overflow-x-auto"><table className="data-table proforma-list"><thead><tr><th>Proforma invoice</th><th>Consignee</th><th>Amount</th><th>Actions</th></tr></thead><tbody>{filtered.map(c => <tr key={c.id} className={revealedId === c.id ? 'delete-revealed' : ''} onPointerDown={event => { dragStart.current = { id: c.id, x: event.clientX }; }} onPointerUp={event => { const start = dragStart.current; dragStart.current = null; if (!start || start.id !== c.id) return; const distance = event.clientX - start.x; if (distance < -55) setRevealedId(c.id); else if (distance > 35 || revealedId === c.id) setRevealedId(null); }}><td><button className="invoice-link" onClick={() => onSelectCase(c.id)}>{c.proformaNo}<ArrowUpRight size={15} /></button></td><td><span className="font-medium">{c.parties.consignee.name}</span></td><td className="tabular-nums font-semibold whitespace-nowrap">{formatCurrency(calculateCaseSummary(c).cnfTotal, c.currencySymbol)}<p className="muted mt-1 font-normal">{c.currency}</p></td><td><div className="row-actions"><button onClick={() => onSelectCase(c.id)} title="Open workflow" aria-label={`Open ${c.proformaNo}`}><ArrowUpRight size={17} /></button><button onClick={() => onClone(c.id)} title="Duplicate proforma" aria-label={`Duplicate ${c.proformaNo}`}><Copy size={16} /></button><button className="swipe-delete-button" onClick={() => onDelete(c.id)} title="Delete workflow" aria-label={`Delete ${c.proformaNo}`}><Trash2 size={16} /><span>Delete</span></button></div></td></tr>)}</tbody></table></div>
      {!filtered.length && <div className="empty-state"><FileText size={32} /><h3>{proformas.length ? 'No matching proforma invoices' : 'Your first invoice starts here'}</h3><p>{proformas.length ? 'Try another search.' : 'Save a consignee, then create a proforma invoice and add your items.'}</p><button className="primary-button" onClick={onCreate}><Plus size={16} />Create invoice</button></div>}
    </section>
  </div>;
}
