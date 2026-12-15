import { createPortal } from 'react-dom';
import { useQueryValue } from '../app/useQueryValue';
import { PageHeader } from './ui/PageHeader';
import { SearchField } from './ui/SearchField';
import { usePagination } from '../hooks/usePagination';
import { FormField } from './FormField';
import { Pagination } from './ui/Pagination';
import { invoiceReadiness } from '../utils/invoiceReadiness';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, FileText, ArrowUpRight, FilePenLine, Trash2, MoreHorizontal } from 'lucide-react';
import { ExportCase } from '../types/exportTypes';
import { calculateCaseSummary, formatCurrency } from '../utils/calculations';
import { invoiceRegisterEntries } from '../utils/invoiceRegister';

export function CasesListView({ cases, onSelectCase, onCreate, onCorrect, onDelete }: {
  cases: ExportCase[]; onSelectCase: (id: string) => void; onCreate: () => void;
  onCorrect: (source: ExportCase) => void; onDelete: (id: string) => void;
}) {
  const [search, setSearch] = useQueryValue('invoicesSearch', '', 'invoicesPage');
  const [statusFilter, setStatusFilter] = useQueryValue('invoicesStatus', 'all', 'invoicesPage');
  const [actions, setActions] = useState<{ invoice: ExportCase; top: number; left: number } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ExportCase | null>(null);
  const [deleteWord, setDeleteWord] = useState('');
  const menu = useRef<HTMLDivElement>(null);
  const actionButton = useRef<HTMLButtonElement | null>(null);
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
  const correctionSource = actions ? latestDocument(actions.invoice) : null;

  function closeActions() {
    setActions(null);
  }

  function openActions(event: React.MouseEvent<HTMLButtonElement>, invoice: ExportCase) {
    const trigger = event.currentTarget;
    if (actions?.invoice.id === invoice.id) { closeActions(); return; }
    actionButton.current = trigger;
    const bounds = trigger.getBoundingClientRect();
    setActions({
      invoice,
      left: Math.max(8, bounds.right - 220),
      top: bounds.bottom + 108 <= window.innerHeight ? bounds.bottom + 4 : Math.max(8, bounds.top - 100),
    });
  }

  useEffect(() => {
    if (!actions) return;
    menu.current?.querySelector('button')?.focus({ preventScroll: true });
    function dismiss(event: globalThis.PointerEvent) {
      if (event.target instanceof Node && !menu.current?.contains(event.target) && !actionButton.current?.contains(event.target)) setActions(null);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setActions(null);
      actionButton.current?.focus({ preventScroll: true });
    }
    function onMove() { setActions(null); }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [actions]);

  function closeDelete() {
    setConfirmDelete(null);
    requestAnimationFrame(() => actionButton.current?.focus({ preventScroll: true }));
  }

  return <div className="page-content invoices-page">
    <PageHeader title="Invoices" description="Track shipments from proforma to final documents." actions={<button className="primary-button" onClick={onCreate}><Plus size={18} />Create invoice</button>} />
    <section className="surface invoice-register">
      <div className="table-toolbar">
        <SearchField label="Search invoices" placeholder="Search invoice or consignee" value={search} onChange={value => { setSearch(value); closeActions(); }} />
        <label className="sort-control">Status
          <select aria-label="Filter invoices by status" value={statusFilter} onChange={event => { setStatusFilter(event.target.value); closeActions(); }}>
            <option value="all">All invoices</option>
            <option value="attention">Needs attention</option>
            <option value="ready">Details complete</option>
          </select>
        </label>
      </div>
      <div className="invoice-register-table"><table className="data-table proforma-list" aria-label="Invoice register">
        <thead><tr><th scope="col">Proforma invoice</th><th scope="col">Consignee</th><th scope="col">Status / next step</th><th scope="col">Amount</th><th scope="col">Actions</th></tr></thead>
        <tbody>{pagination.rows.map(c => {
          return <tr key={c.id} data-invoice-id={c.id}>
            <td className="invoice-register-number"><button type="button" className="invoice-link" aria-label={`Open ${c.proformaNo}`} onClick={() => onSelectCase(c.id)}>{c.proformaNo}<ArrowUpRight size={15} /></button></td>
            <td className="invoice-register-consignee"><span className="invoice-consignee font-medium">{c.parties.consignee.name}</span></td>
            <td className="invoice-register-status"><span className="status-badge">{checks(c).length ? 'Draft - needs review' : latestDocument(c).stage === 'FINAL' ? 'Final documents ready' : latestDocument(c).stage === 'CUSTOMS' ? 'Awaiting shipment' : 'Proforma ready'}</span><span className="invoice-next-step">{checks(c)[0] || (latestDocument(c).stage === 'FINAL' ? 'Download the document pack' : latestDocument(c).stage === 'CUSTOMS' ? 'Add shipping details for the final set' : 'Prepare customs after approval and LC')}</span></td>
            <td className="invoice-list-amount tabular-nums font-semibold">{formatCurrency(calculateCaseSummary(c).cnfTotal, c.currencySymbol)}<p className="muted font-normal">{c.currency}</p></td>
            <td className="invoice-register-actions">
              <button type="button" className="invoice-action-button" aria-label={`More actions for ${c.proformaNo}`}
                aria-expanded={actions?.invoice.id === c.id}
                aria-controls={actions?.invoice.id === c.id ? 'invoice-action-options' : undefined}
                onClick={event => openActions(event, c)}><MoreHorizontal size={20} /></button>
            </td>
          </tr>;
        })}</tbody>
      </table></div>
      <Pagination {...pagination} />
      {!filtered.length && <div className="empty-state"><FileText size={32} /><h3>{proformas.length ? 'No matching proforma invoices' : 'Your first invoice starts here'}</h3><p>{proformas.length ? 'Try another search.' : 'Save a consignee, then create a proforma invoice and add your items.'}</p><button className="primary-button" onClick={onCreate}><Plus size={16} />Create invoice</button></div>}
    </section>
    {actions && createPortal(<div id="invoice-action-options" ref={menu} className="invoice-action-menu" role="group"
      aria-label={`Actions for ${actions.invoice.proformaNo}`} style={{ top: actions.top, left: actions.left }}
      onBlur={event => { if (event.relatedTarget && event.relatedTarget !== actionButton.current && !event.currentTarget.contains(event.relatedTarget)) closeActions(); }}>
      {correctionSource && correctionSource.stage !== 'PROFORMA' && (
        <button type="button" onClick={() => { closeActions(); onCorrect(correctionSource); }}>
          <FilePenLine size={16} />Create corrected draft
        </button>
      )}
      <button type="button" className="invoice-delete-action" onClick={() => {
        setDeleteWord('');
        setConfirmDelete(actions.invoice);
        closeActions();
      }}><Trash2 size={16} />Delete</button>
    </div>, document.body)}
    {confirmDelete && <div className="modal-backdrop">
      <form className="modal-card" role="dialog" aria-modal="true" aria-labelledby="delete-invoice-title" onSubmit={event => {
        event.preventDefault();
        if (deleteWord.trim().toLowerCase() !== 'delete') return;
        onDelete(confirmDelete.id);
        setConfirmDelete(null);
      }}>
        <h2 id="delete-invoice-title">Delete invoice {confirmDelete.proformaNo}?</h2>
        <p>This deletes the invoice and its linked Customs and Final documents. This cannot be undone.</p>
        <FormField label="Type delete to confirm" value={deleteWord} onChange={setDeleteWord} />
        <div className="form-actions">
          <button type="button" className="secondary-button" aria-label="Cancel deletion" onClick={closeDelete}>Cancel</button>
          <button type="submit" className="danger-button" disabled={deleteWord.trim().toLowerCase() !== 'delete'}>Delete invoice</button>
        </div>
      </form>
    </div>}
  </div>;
}
