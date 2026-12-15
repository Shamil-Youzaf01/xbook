import { useQueryValue } from '../app/useQueryValue';
import { PageHeader } from './ui/PageHeader';
import { SearchField } from './ui/SearchField';
import { usePagination } from '../hooks/usePagination';
import { Pagination } from './ui/Pagination';
import { invoiceReadiness } from '../utils/invoiceReadiness';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent } from 'react';
import { Plus, FileText, ArrowUpRight, Copy, Trash2, MoreHorizontal, X } from 'lucide-react';
import { ExportCase } from '../types/exportTypes';
import { calculateCaseSummary, formatCurrency } from '../utils/calculations';
import { invoiceRegisterEntries } from '../utils/invoiceRegister';

type Swipe = { id: string; pointerId: number; x: number; y: number; open: boolean; horizontal: boolean };

export function CasesListView({ cases, onSelectCase, onCreate, onClone, onDelete }: { cases: ExportCase[]; onSelectCase: (id: string) => void; onCreate: () => void; onClone: (id: string) => void; onDelete: (id: string) => void }) {
  const [search, setSearch] = useQueryValue('invoicesSearch', '', 'invoicesPage');
  const [statusFilter, setStatusFilter] = useQueryValue('invoicesStatus', 'all', 'invoicesPage');
  const [revealedId, setRevealedId] = useState<string | null>(null);
  const [dragged, setDragged] = useState<{ id: string; progress: number } | null>(null);
  const dragStart = useRef<Swipe | null>(null);
  const suppressClickUntil = useRef(0);
  const proformas = useMemo(() => invoiceRegisterEntries(cases), [cases]);
  const latest = useMemo(() => {
    const documents = new Map<string, ExportCase>();
    const numbers = new Map<string, string[]>();
    const rank = { PROFORMA: 0, CUSTOMS: 1, FINAL: 2 };
    for (const document of cases) {
      const id = document.workflowId || document.id;
      const existing = documents.get(id);
      if (!existing || rank[document.stage] > rank[existing.stage]) documents.set(id, document);
      const workflowNumbers = numbers.get(id) ?? [];
      workflowNumbers.push(document.commercialInvoiceNo, document.proformaNo);
      numbers.set(id, workflowNumbers);
    }
    return { documents, numbers };
  }, [cases]);
  const readiness = useMemo(() => new Map([...latest.documents].map(([id, document]) => [id, invoiceReadiness(document)])), [latest]);
  const latestDocument = (invoice: ExportCase) => latest.documents.get(invoice.workflowId || invoice.id) || invoice;
  const checks = (invoice: ExportCase) => readiness.get(invoice.workflowId || invoice.id) || [];
  const filtered = proformas.filter(proforma => {
    const workflowNumbers = latest.numbers.get(proforma.workflowId || proforma.id) ?? [];
    if (statusFilter === 'attention' && !checks(proforma).length) return false;
    if (statusFilter === 'ready' && checks(proforma).length) return false;
    return (workflowNumbers.join(' ') + ' ' + proforma.parties.consignee.name).toLowerCase().includes(search.trim().toLowerCase());
  });

  filtered.sort((a, b) => b.lastModified.localeCompare(a.lastModified));
  const pagination = usePagination(filtered, 'invoicesPage');

  function closeActions(id?: string) {
    setRevealedId(null); setDragged(null); dragStart.current = null;
    if (id) requestAnimationFrame(() => document.getElementById('invoice-more-' + id)?.focus({ preventScroll: true }));
  }

  function revealActions(id: string) {
    setRevealedId(id);
    requestAnimationFrame(() => document.getElementById('invoice-delete-' + id)?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true }));
  }

  useEffect(() => {
    if (!revealedId) return;
    function dismiss(event: globalThis.PointerEvent) {
      if (!(event.target instanceof Element) || event.target.closest('[data-invoice-id]')?.getAttribute('data-invoice-id') !== revealedId) closeActions();
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') { event.preventDefault(); closeActions(revealedId!); }
    }
    document.addEventListener('pointerdown', dismiss, true);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', dismiss, true); document.removeEventListener('keydown', escape); };
  }, [revealedId]);

  function startSwipe(event: PointerEvent<HTMLTableRowElement>, id: string) {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClickUntil.current = 0;
    if ((event.target as Element).closest('.invoice-actions')) return;
    dragStart.current = { id, pointerId: event.pointerId, x: event.clientX, y: event.clientY, open: revealedId === id, horizontal: false };
  }
  function moveSwipe(event: PointerEvent<HTMLTableRowElement>) {
    const start = dragStart.current;
    if (!start || start.pointerId !== event.pointerId) return;
    const dx = event.clientX - start.x, dy = event.clientY - start.y;
    if (!start.horizontal) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
      if (Math.abs(dy) >= Math.abs(dx)) { dragStart.current = null; return; }
      start.horizontal = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    setDragged({ id: start.id, progress: Math.max(0, Math.min(1, (start.open ? 1 : 0) - dx / 100)) });
  }
  function endSwipe(event: PointerEvent<HTMLTableRowElement>) {
    const start = dragStart.current;
    dragStart.current = null; setDragged(null);
    if (!start || start.pointerId !== event.pointerId) return;
    const dx = event.clientX - start.x;
    if (start.horizontal) {
      suppressClickUntil.current = performance.now() + 350;
      setRevealedId(dx < -45 ? start.id : dx > 35 ? null : start.open ? start.id : null);
    } else if (start.open) setRevealedId(null);
  }
  function cancelSwipe() { dragStart.current = null; setDragged(null); }

  return <div className="page-content invoices-page" onClickCapture={event => {
    if (performance.now() < suppressClickUntil.current && (event.target as Element).closest('[data-invoice-id]') && !(event.target as Element).closest('.invoice-actions')) { event.preventDefault(); event.stopPropagation(); suppressClickUntil.current = 0; }
  }}>
    <PageHeader title="Invoices" description="Track shipments from proforma to final documents." actions={<button className="primary-button" onClick={onCreate}><Plus size={18} />Create invoice</button>} />
    <section className="surface invoice-register">
      <div className="table-toolbar">
        <SearchField label="Search invoices" placeholder="Search invoice or consignee?" value={search} onChange={value => { setSearch(value); closeActions(); }} />
        <label className="sort-control">Status
          <select aria-label="Filter invoices by status" value={statusFilter} onChange={event => { setStatusFilter(event.target.value); closeActions(); }}>
            <option value="all">All invoices</option>
            <option value="attention">Needs attention</option>
            <option value="ready">Details complete</option>
          </select>
        </label>
      </div>
      <div className="overflow-x-auto"><table className="data-table proforma-list">
        <thead><tr><th scope="col">Proforma invoice</th><th scope="col">Consignee</th><th scope="col">Status / next step</th><th scope="col">Amount</th><th scope="col">Actions</th></tr></thead>
        <tbody>{pagination.rows.map(c => {
          const revealed = revealedId === c.id;
          const progress = dragged?.id === c.id ? dragged.progress : revealed ? 1 : 0;
          return <tr key={c.id} data-invoice-id={c.id} className={revealed ? 'delete-revealed' : ''} onPointerDown={event => startSwipe(event, c.id)} onPointerMove={moveSwipe} onPointerUp={endSwipe} onPointerCancel={cancelSwipe} onLostPointerCapture={event => { if (event.target === event.currentTarget && !event.currentTarget.hasPointerCapture(event.pointerId)) cancelSwipe(); }}>
            <td><button className="invoice-link" onClick={() => onSelectCase(c.id)}>{c.proformaNo}<ArrowUpRight size={15} /></button></td>
            <td><span className="invoice-consignee font-medium">{c.parties.consignee.name}</span></td>
            <td><span className="status-badge">{checks(c).length ? 'Draft - needs review' : latestDocument(c).stage === 'FINAL' ? 'Final documents ready' : latestDocument(c).stage === 'CUSTOMS' ? 'Awaiting shipment' : 'Proforma ready'}</span><span className="invoice-next-step">{checks(c)[0] || (latestDocument(c).stage === 'FINAL' ? 'Download the document pack' : latestDocument(c).stage === 'CUSTOMS' ? 'Add shipping details for the final set' : 'Prepare customs after approval and LC')}</span></td>
            <td className="invoice-list-amount tabular-nums font-semibold whitespace-nowrap">{formatCurrency(calculateCaseSummary(c).cnfTotal, c.currencySymbol)}<p className="muted mt-1 font-normal">{c.currency}</p></td>
            <td><div className={'invoice-actions' + (dragged?.id === c.id ? ' is-dragging' : '')} style={{ '--delete-progress': progress } as CSSProperties}>
              <div className="invoice-actions-default" inert={revealed} aria-hidden={revealed}>
                <button className="invoice-action-button" onClick={() => onSelectCase(c.id)} title="Open workflow" aria-label={'Open ' + c.proformaNo}><ArrowUpRight size={17} /></button>
                <button className="invoice-action-button" onClick={() => onClone(c.id)} title="Duplicate proforma" aria-label={'Duplicate ' + c.proformaNo}><Copy size={16} /></button>
                <button className="invoice-action-button" id={'invoice-more-' + c.id} aria-label={'More actions for ' + c.proformaNo} aria-expanded={revealed} aria-controls={'invoice-delete-' + c.id} title="More actions" onClick={() => revealed ? closeActions(c.id) : revealActions(c.id)}><MoreHorizontal size={19} /></button>
              </div>
              <div className="invoice-actions-delete" id={'invoice-delete-' + c.id} inert={!revealed} aria-hidden={!revealed}>
                <button className="swipe-delete-button" onClick={() => { onDelete(c.id); closeActions(c.id); }} title="Delete workflow" aria-label={'Delete ' + c.proformaNo}><Trash2 size={16} /><span>Delete</span></button>
                <button className="invoice-action-button invoice-action-close" aria-label={'Close actions for ' + c.proformaNo} title="Close actions" onClick={() => closeActions(c.id)}><X size={17} /></button>
              </div>
            </div></td>
          </tr>;
        })}</tbody>
      </table></div>
      <Pagination {...pagination} />
      {!filtered.length && <div className="empty-state"><FileText size={32} /><h3>{proformas.length ? 'No matching proforma invoices' : 'Your first invoice starts here'}</h3><p>{proformas.length ? 'Try another search.' : 'Save a consignee, then create a proforma invoice and add your items.'}</p><button className="primary-button" onClick={onCreate}><Plus size={16} />Create invoice</button></div>}
    </section>
  </div>;
}
