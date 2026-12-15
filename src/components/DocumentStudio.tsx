import { invoiceReadiness } from '../utils/invoiceReadiness';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Printer, Download, FileDown, FileText, LoaderCircle } from 'lucide-react';
import { AppSettings, CompanyInfo, ExportCase, VehicleItem, isVehicleItem } from '../types/exportTypes';
import { InvoiceTemplate } from './InvoiceTemplate';
import { SupportingDocument, SupportingKind } from './SupportingDocument';
import { documentFilename, downloadDocuments, DownloadFormat } from '../utils/documentExport';
import { useToast } from './ToastProvider';

type Artifact = { id: string; kind: 'invoice' | SupportingKind; label: string; filename: string; vehicle?: VehicleItem };

export function DocumentStudio({ currentCase: invoice, settings, company, onExportCSV }: { currentCase: ExportCase; settings: AppSettings; company: CompanyInfo; onExportCSV: () => void }) {
  const toast = useToast();
  const [selected, setSelected] = useState('invoice');
  const [ready, setReady] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const artifactsRoot = useRef<HTMLDivElement>(null);
  const vehicles = useMemo(() => invoice.items.filter(isVehicleItem), [invoice.items]);
  const undertakingId = (vehicle: VehicleItem) => `lou:${vehicle.id}`;
  const artifacts = useMemo<Artifact[]>(() => [
    { id: 'invoice', kind: 'invoice', label: invoice.stage === 'PROFORMA' ? 'Proforma invoice' : 'Commercial invoice & packaging list', filename: documentFilename(invoice, invoice.stage === 'PROFORMA' ? 'PROFORMA_INVOICE' : 'COMMERCIAL_INVOICE_PACKAGING_LIST') },
    ...(invoice.stage === 'PROFORMA' && vehicles.length ? [{
      id: 'lut', kind: 'lou' as const, label: 'Letters of undertaking',
      filename: documentFilename(invoice, 'LETTERS_OF_UNDERTAKING'),
    }] : []),
    ...(invoice.stage === 'FINAL' ? [
      ...invoice.items.filter(isVehicleItem).map(vehicle => ({ id: `noc:${vehicle.id}`, kind: 'noc' as const, label: `NOC · ${vehicle.modelName}`, filename: documentFilename(invoice, 'NOC', vehicle), vehicle })),
      { id: 'beneficiary', kind: 'beneficiary' as const, label: 'Beneficiary certificate', filename: documentFilename(invoice, 'BENEFICIARY_CERTIFICATE') },
    ] : []),
  ], [invoice, vehicles]);
  const active = artifacts.find(doc => doc.id === selected) || artifacts[0];
  const markReady = useCallback((id: string, value: boolean) => setReady(prev => prev[id] === value ? prev : { ...prev, [id]: value }), []);
  const invoiceReady = useCallback((value: boolean) => markReady('invoice', value), [markReady]);
  const issues = invoiceReadiness(invoice);
  const isReady = (doc: Artifact) => doc.kind === 'lou'
    ? vehicles.every(vehicle => ready[undertakingId(vehicle)])
    : ready[doc.id];
  const allReady = artifacts.every(isReady) && !issues.length;
  const undertakings = artifacts.find(doc => doc.kind === 'lou');
  const nocs = artifacts.filter(doc => doc.kind === 'noc');

  async function download(documents: Artifact[], format: DownloadFormat = 'pdf') {
    if (!artifactsRoot.current) return;
    setBusy(true); setError(''); setProgress(`Preparing ${format.toUpperCase()} download...`);
    try {
      const elements = [...artifactsRoot.current.querySelectorAll<HTMLElement>('[data-artifact-id]')];
      const exports = documents.map(doc => ({ element: elements.find(el => el.dataset.artifactId === doc.id)!, filename: doc.filename }));
      await downloadDocuments(exports, documentFilename(invoice, `DOCUMENTS_${format.toUpperCase()}`).replace(/\.pdf$/, '.zip'), setProgress, format);
      setProgress('Documents downloaded.'); toast.success(documents.length === 1 ? `${format.toUpperCase()} downloaded.` : `${documents.length} separate ${format.toUpperCase()} files downloaded.`);
    } catch (error) { const message = error instanceof Error ? error.message : 'The download failed.'; setError(message); toast.error(message); setProgress(''); }
    finally { setBusy(false); }
  }
  function print() {
    const original = document.title; document.title = active.filename.replace(/\.pdf$/, '');
    window.addEventListener('afterprint', () => { document.title = original; }, { once: true }); window.print();
  }

  return <div className="document-studio">
    <div className="stage-document-summary no-print"><h2>{invoice.stage === 'PROFORMA' ? 'Proforma document set' : invoice.stage === 'CUSTOMS' ? 'Customs approval document' : 'Final shipping document set'}</h2><p className="muted">{invoice.stage === 'PROFORMA' ? (undertakings ? 'Proforma invoice and one combined file with the undertakings for all vehicles.' : 'Proforma invoice.') : invoice.stage === 'CUSTOMS' ? 'Commercial Invoice & Packaging List with LC number and date. Shipping fields remain blank pending customs clearance.' : 'Complete Commercial Invoice & Packaging List, NOC, and Beneficiary Certificate using the final LC and shipping details.'}</p></div>
    <div className="document-toolbar no-print"><div className="filter-tabs"><button className={active.kind === 'invoice' ? 'active' : ''} onClick={() => setSelected('invoice')}>{artifacts[0].label}</button>{undertakings && <button className={active.kind === 'lou' ? 'active' : ''} onClick={() => setSelected(undertakings.id)}>{undertakings.label} ({vehicles.length})</button>}{nocs.length > 0 && <button className={active.kind === 'noc' ? 'active' : ''} onClick={() => setSelected(nocs[0].id)}>NOC certificates ({nocs.length})</button>}{artifacts.filter(doc => doc.kind === 'beneficiary').map(doc => <button key={doc.id} className={active.id === doc.id ? 'active' : ''} onClick={() => setSelected(doc.id)}>{doc.label}</button>)}</div></div>
    {issues.length > 0 && <div className="readiness-panel no-print"><strong>Draft preview — finish these checks before downloading</strong><ul>{issues.map(issue => <li key={issue}>{issue}</li>)}</ul></div>}
    <div className="document-download-actions no-print" aria-label="Document downloads">
      <button className="secondary-button" onClick={print} disabled={busy || !isReady(active) || Boolean(issues.length)}><Printer size={16} />Print / Save PDF</button>
      <button className="secondary-button" onClick={() => void download([active], 'pdf')} disabled={busy || !isReady(active) || Boolean(issues.length)}><Download size={16} />Download this PDF</button>
      <button className="secondary-button" onClick={() => void download([active], 'pptx')} disabled={busy || !isReady(active) || Boolean(issues.length)}><Download size={16} />Download this PPTX</button>
      <button className="secondary-button" onClick={onExportCSV} disabled={busy}><FileDown size={16} />Export CSV</button>
      <button className="primary-button document-pack-button" onClick={() => void download(artifacts, 'pdf')} disabled={busy || !allReady}><Download size={16} />Download document pack ({artifacts.length})</button>
      <button className="primary-button" onClick={() => void download(artifacts, 'pptx')} disabled={busy || !allReady}><Download size={16} />Download all PPTX ({artifacts.length})</button>
    </div>
    <p className="muted download-format-note no-print">Multiple documents download in a ZIP. PowerPoint text and borders are editable. Uploaded letterheads, logos, and seals remain images. Totals are calculated in Xbook.</p>
    {progress && <p role="status" className={busy ? 'loading-status mt-3 no-print' : 'muted mt-3 no-print'}>{busy && <LoaderCircle size={16} className="spin" />}{progress}</p>}{error && <p role="alert" className="storage-error no-print">{error}</p>}
    <div className="print-caption no-print"><FileText size={15} /><span>A4 · Times New Roman · {settings.printTableSize} pt invoice text · Header and footer repeated on every page</span></div>
    {active.kind === 'noc' && <div className="vehicle-document-picker no-print">
      <div className="section-heading"><div><h3>Individual vehicle NOCs</h3><p className="muted">Choose a vehicle to preview or download its document.</p></div></div>
      <div className="vehicle-document-grid">{nocs.map(doc => <button key={doc.id} className={active.id === doc.id ? 'active' : ''} onClick={() => setSelected(doc.id)}>
        <strong>{doc.vehicle?.modelName}</strong><span>{doc.vehicle?.chassisNo || 'Chassis pending'}</span>
      </button>)}</div>
      <p className="muted mt-3">File: {active.filename}</p>
    </div>}
    <div className="document-scroll" ref={artifactsRoot}>{artifacts.map(doc => <div key={doc.id} data-artifact-id={doc.id} className={active.id === doc.id ? 'document-preview' : 'document-offscreen no-print'} aria-hidden={active.id !== doc.id}>
      {doc.kind === 'invoice' ? <InvoiceTemplate invoice={invoice} settings={settings} company={company} onReady={invoiceReady} />
        : doc.kind === 'lou' ? <div className="lut-bundle">
          {vehicles.map(vehicle => <SupportingDocument key={vehicle.id} id={undertakingId(vehicle)} kind="lou" invoice={invoice} vehicle={vehicle} settings={settings} company={company} onReady={markReady} />)}
        </div>
        : <SupportingDocument id={doc.id} kind={doc.kind} invoice={invoice} vehicle={doc.vehicle} settings={settings} company={company} onReady={markReady} />}
    </div>)}</div>
  </div>;
}
