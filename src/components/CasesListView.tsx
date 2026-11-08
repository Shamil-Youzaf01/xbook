import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent } from 'react';
import { Plus, Search, FileText, ArrowUpRight, Copy, Trash2, MoreHorizontal, X, MoveHorizontal } from 'lucide-react';
import { ExportCase } from '../types/exportTypes';
import { calculateCaseSummary, formatCurrency } from '../utils/calculations';

type Swipe = { id: string; pointerId: number; x: number; y: number; open: boolean; horizontal: boolean };

export function CasesListView({ cases, onSelectCase, onCreate, onClone, onDelete }: { cases: ExportCase[]; onSelectCase: (id: string) => void; onCreate: () => void; onClone: (id: string) => void; onDelete: (id: string) => void }) {
  const [search, setSearch] = useState('');
  const [revealedId, setRevealedId] = useState<string | null>(null);
  const [dragged, setDragged] = useState<{ id: string; progress: number } | null>(null);
  const dragStart = useRef<Swipe | null>(null);
  const suppressClickUntil = useRef(0);
  const proformas = cases.filter(invoice => invoice.stage === 'PROFORMA');
  const filtered = proformas.filter(proforma => {
    const workflow = cases.filter(document => (document.workflowId || document.id) === (proforma.workflowId || proforma.id));
    return (workflow.map(document => document.commercialInvoiceNo + ' ' + document.proformaNo).join(' ') + ' ' + proforma.parties.consignee.name).toLowerCase().includes(search.trim().toLowerCase());
  });

  function closeActions(id?: string) {
    setRevealedId(null); setDragged(null); dragStart.current = null;
    if (id) requestAnimationFrame(() => document.getElementById('invoice-more-' + id)?.focus());
  }

  function revealActions(id: string) {
    setRevealedId(id);
    requestAnimationFrame(() => document.getElementById('invoice-delete-' + id)?.querySelector<HTMLButtonElement>('button')?.focus());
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
    <div className="page-heading"><div><p className="eyebrow">EXPORT DOCUMENTATION</p><h1>Invoices</h1><p>Create, manage, and print your export invoices in one place.</p></div><button className="primary-button" onClick={onCreate}><Plus size={18} />Create invoice</button></div>
    <section className="surface invoice-register">
      <div className="table-toolbar">
        <div className="search-field"><Search size={17} /><input aria-label="Search invoices" placeholder="Search invoice or consignee…" value={search} onChange={e => { setSearch(e.target.value); closeActions(); }} /></div>
        <p className="invoice-swipe-hint"><MoveHorizontal size={14} aria-hidden="true" />Swipe left for delete, or use <MoreHorizontal size={15} aria-label="More actions" /></p>
      </div>
      <div className="overflow-x-auto"><table className="data-table proforma-list">
        <thead><tr><th scope="col">Proforma invoice</th><th scope="col">Consignee</th><th scope="col">Amount</th><th scope="col">Actions</th></tr></thead>
        <tbody>{filtered.map(c => {
          const revealed = revealedId === c.id;
          const progress = dragged?.id === c.id ? dragged.progress : revealed ? 1 : 0;
          return <tr key={c.id} data-invoice-id={c.id} className={revealed ? 'delete-revealed' : ''} onPointerDown={event => startSwipe(event, c.id)} onPointerMove={moveSwipe} onPointerUp={endSwipe} onPointerCancel={cancelSwipe} onLostPointerCapture={event => { if (event.target === event.currentTarget && !event.currentTarget.hasPointerCapture(event.pointerId)) cancelSwipe(); }}>
            <td><button className="invoice-link" onClick={() => onSelectCase(c.id)}>{c.proformaNo}<ArrowUpRight size={15} /></button></td>
            <td><span className="invoice-consignee font-medium">{c.parties.consignee.name}</span></td>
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
      {!filtered.length && <div className="empty-state"><FileText size={32} /><h3>{proformas.length ? 'No matching proforma invoices' : 'Your first invoice starts here'}</h3><p>{proformas.length ? 'Try another search.' : 'Save a consignee, then create a proforma invoice and add your items.'}</p><button className="primary-button" onClick={onCreate}><Plus size={16} />Create invoice</button></div>}
    </section>
  </div>;
}
