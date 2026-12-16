import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, FileScan, UploadCloud, X } from 'lucide-react';
import type { CatalogItem, ExportCase, VehicleItem } from '../types/exportTypes';
import { isVehicleItem } from '../types/exportTypes';
import { validateEngineNumber, normalizeEngineType } from '../utils/engineValidation';
import { applyCatalog, matchCatalog, matchingScanProducts, scanGroup, type ScanGroup, type ScanPage } from '../utils/scanReview';
import { checkDuplicates, vinError } from '../utils/vinValidator';
import { FormField } from './FormField';
import { RcDocumentPreview } from './RcDocumentPreview';
import { SavedItemPicker } from './SavedItemPicker';
import { MonthYearField } from './MonthYearField';
import { displayMonthYear, normalizeMonthYear } from '../utils/monthYear';

type ScanDocument = ScanGroup & {
  file?: File;
  pages: ScanPage[];
  status: 'queued' | 'reading' | 'review';
  issue?: string;
};

function makeDocument(file?: File): ScanDocument {
  return { ...scanGroup([], file?.name || 'Manual entry'), file, pages: [], status: file ? 'queued' : 'review' };
}

function invalidDate(vehicle: VehicleItem) {
  return normalizeMonthYear(vehicle.manufacturingMonthYear) === undefined
    || normalizeMonthYear(vehicle.registrationMonthYear) === undefined;
}

export function DocumentExtractorModal({ isOpen, onClose, currentCase, catalog, onAddExtractedVehicles }: {
  isOpen: boolean; onClose: () => void; currentCase: ExportCase; catalog: CatalogItem[];
  onAddExtractedVehicles: (vehicles: VehicleItem[]) => void;
}) {
  const controller = useRef<AbortController | null>(null);
  const [documents, setDocuments] = useState<ScanDocument[]>([]);
  const [active, setActive] = useState('');
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [mobilePanel, setMobilePanel] = useState<'source' | 'review'>('review');
  const current = documents.find(document => document.id === active);
  const busy = documents.some(document => document.status !== 'review');
  const vehicleCatalog = useMemo(() => catalog.filter(item => item.itemType !== 'spare'), [catalog]);
  useEffect(() => () => controller.current?.abort(), []);

  function requestClose() {
    if (documents.length && !window.confirm('Close this scan? Vehicles you have not added will be discarded.')) return;
    controller.current?.abort();
    onClose();
  }

  function changeDocument(id: string, change: (document: ScanDocument) => ScanDocument) {
    setDocuments(previous => previous.map(document => document.id === id ? change(document) : document));
  }

  function update(patch: Partial<VehicleItem>) {
    const weight = patch.netWeight ?? patch.grossWeight;
    if (weight !== undefined) patch = { ...patch, netWeight: weight, grossWeight: weight,
      missingFields: patch.missingFields?.length ? ['netWeight', 'grossWeight'] : [] };
    const identityChanged = 'chassisNo' in patch || 'engineNo' in patch;
    changeDocument(active, document => ({
      ...document,
      vehicle: {
        ...document.vehicle, ...patch,
        isVerified: identityChanged ? false : patch.isVerified ?? document.vehicle.isVerified,
        missingFields: [...new Set([...(document.vehicle.missingFields || []).filter(key => !(key in patch)), ...(patch.missingFields || [])])],
        fieldSources: { ...document.vehicle.fieldSources, ...Object.fromEntries(Object.keys(patch).map(key => [key, 'manual' as const])) },
      },
    }));
  }

  function addDocuments(entries: ScanDocument[]) {
    setDocuments(previous => [...previous, ...entries]);
    if (!active) setActive(entries[0].id);
    setMobilePanel('review');
  }

  async function upload(event: React.ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (!selected.length || controller.current) return;
    const accepted: { file: File; document: ScanDocument }[] = [];
    const rejected: string[] = [];
    for (const file of selected) {
      if (file.size > 25 * 1024 * 1024 || !/\.(png|jpe?g|webp|pdf)$/i.test(file.name)) {
        rejected.push(file.name);
      } else {
        accepted.push({ file, document: makeDocument(file) });
      }
    }
    setError(rejected.length ? 'Choose PNG, JPEG, WebP or PDF files up to 25 MB. Skipped: ' + rejected.join(', ') : '');
    if (!accepted.length) return;
    addDocuments(accepted.map(entry => entry.document));
    const scan = new AbortController();
    controller.current = scan;
    try {
      for (const { file, document } of accepted) {
        if (scan.signal.aborted) break;
        setProgress('Preparing private OCR?');
        changeDocument(document.id, entry => ({ ...entry, status: 'reading' }));
        try {
          const { scanRc } = await import('../utils/browserOcr');
          const result = await scanRc(file, setProgress, scan.signal);
          if (scan.signal.aborted) break;
          const { vehicle, conflicts } = scanGroup(result.pages, file.name);
          changeDocument(document.id, entry => ({
            ...entry, vehicle, conflicts, pages: result.pages, status: 'review',
            issue: result.text.trim() ? undefined : 'No readable text found. Enter the vehicle details manually.',
          }));
        } catch (reason) {
          if (scan.signal.aborted) break;
          const issue = reason instanceof Error ? reason.message : 'Scanning failed. Enter the vehicle details manually.';
          changeDocument(document.id, entry => ({ ...entry, status: 'review', issue }));
        }
      }
    } finally {
      controller.current = null;
    }
  }

  const engineError = current ? validateEngineNumber(current.vehicle.engineNo) : null;
  const identityReady = documents.length > 0 && documents.every(({ vehicle }) =>
    vehicle.isVerified && vehicle.chassisNo.trim() && !vinError(vehicle.chassisNo, vehicle.itemType) && !validateEngineNumber(vehicle.engineNo));

  function save(verified: boolean) {
    if (busy || (verified && !identityReady)) return;
    const invalidVin = documents.find(({ vehicle }) => vehicle.chassisNo && vinError(vehicle.chassisNo, vehicle.itemType));
    if (invalidVin) {
      setActive(invalidVin.id);
      setMobilePanel('review');
      setError(vinError(invalidVin.vehicle.chassisNo, invalidVin.vehicle.itemType) ?? '');
      return;
    }
    const invalid = documents.find(document => invalidDate(document.vehicle) ||
      (!document.catalogId && matchingScanProducts(document.vehicle, vehicleCatalog).length > 1));
    if (invalid) {
      setActive(invalid.id);
      setMobilePanel('review');
      setError(invalidDate(invalid.vehicle) ? 'Enter dates as OCT-2026 or 10-2026.' : 'Choose the matching saved product before adding this vehicle.');
      return;
    }
    const vehicles = documents.map(document => {
      const matches = document.catalogId ? [] : matchingScanProducts(document.vehicle, vehicleCatalog);
      const vehicle = matches.length === 1 ? applyCatalog(document, matches[0], true).vehicle : document.vehicle;
      return {
        ...vehicle, isVerified: verified || Boolean(vehicle.isVerified),
        manufacturingMonthYear: displayMonthYear(vehicle.manufacturingMonthYear),
        registrationMonthYear: displayMonthYear(vehicle.registrationMonthYear),
        amount: vehicle.units * vehicle.unitRate,
      };
    });
    const duplicates = checkDuplicates([...currentCase.items.filter(isVehicleItem), ...vehicles]);
    if (duplicates.message) { setError(duplicates.message); return; }
    onAddExtractedVehicles(vehicles);
    onClose();
  }

  function selectProduct(item?: CatalogItem) {
    if (item) changeDocument(active, document => ({ ...document, ...applyCatalog(document, item) }));
  }

  function removeDocument() {
    setDocuments(previous => previous.filter(document => document.id !== active));
    setActive(documents.find(document => document.id !== active)?.id ?? '');
    setError('');
  }

  if (!isOpen) return null;
  return <div className="modal-backdrop scan-backdrop"><section role="dialog" aria-modal="true" aria-labelledby="scan-title" className="scan-workspace">
    <header className="scan-header"><div><p className="eyebrow">PRIVATE DOCUMENT SCANNING</p><h2 id="scan-title">Scan, review, add vehicles</h2><p className="muted">The RC stays on this device. Add pricing and HSN from saved products or finish them later.</p></div><button type="button" className="icon-button" aria-label="Close document extraction" onClick={requestClose}><X /></button></header>
    <div className="scan-toolbar">
      <label className="primary-button"><UploadCloud size={17} />Upload documents<input type="file" multiple aria-label="Upload RC or PDF" accept="image/png,image/jpeg,image/webp,application/pdf" disabled={busy} onChange={upload} className="sr-only" /></label>
      <button type="button" className="secondary-button" onClick={() => {
        const document = makeDocument();
        addDocuments([document]);
        setActive(document.id);
        setError('');
      }}>Enter manually</button>
      <span className="muted">One vehicle per file ? Up to 25 pages and 25 MB each</span>
    </div>
    {documents.length > 0 && <div className="scan-vehicle-tabs scan-documents" role="group" aria-label="Vehicle documents">
      {documents.map((document, index) => <button type="button" aria-pressed={document.id === active} key={document.id}
        title={document.file?.name} onClick={() => { setActive(document.id); setError(''); }}>
        {document.vehicle.isVerified && <Check size={14} aria-hidden="true" />}
        <span>{document.file?.name || 'Manual vehicle ' + (index + 1)}</span>
        <small>{document.status === 'review' ? document.pages.length ? document.pages.length + (document.pages.length === 1 ? ' page' : ' pages') : 'Manual review' : document.status === 'reading' ? 'Scanning' : 'Waiting to scan'}</small>
      </button>)}
    </div>}
    <div className="scan-mobile-tabs"><button type="button" aria-pressed={mobilePanel === 'review'} onClick={() => setMobilePanel('review')}>Review vehicles</button><button type="button" aria-pressed={mobilePanel === 'source'} onClick={() => setMobilePanel('source')}>View source</button></div>
    <div className="scan-panels">
      <div className={'scan-source ' + (mobilePanel !== 'source' ? 'scan-mobile-hidden' : '')}>
        <RcDocumentPreview key={current?.id} file={current?.file ?? null} />
        {Boolean(current?.pages.length) && <details className="scan-raw" key={'raw-' + current?.id}><summary>Recognized text</summary>
          <pre>{current?.pages.map(page => 'Page ' + page.number + '\n' + page.text).join('\n')}</pre></details>}
      </div>
      <div className={'scan-review ' + (mobilePanel !== 'review' ? 'scan-mobile-hidden' : '')}>
        {error && <p role="alert" className="storage-error">{error}</p>}
        {current?.issue && <p role="alert" className="storage-error">{current.issue}</p>}
        {!current ? <div className="scan-empty"><FileScan size={40} /><h3>Start with an RC</h3><p>Upload a file for each vehicle you want to add.</p></div>
          : current.status !== 'review' ? <div className="scan-empty" role="status"><FileScan size={36} /><h3>{current.status === 'queued' ? 'Waiting to scan' : 'Reading your document'}</h3>{current.status === 'reading' && <p>{progress}</p>}</div> : <div key={current.id}>
          <div className="scan-section-heading"><h3>Vehicle identity</h3><button type="button" className="text-button scan-remove" onClick={removeDocument}>Remove vehicle</button></div>
          {current.conflicts.length > 0 && <p role="status" className="info-panel">Pages disagree on the {current.conflicts.map(key => key === 'chassisNo' ? 'chassis number' : 'engine number').join(' and ')}. Check the source and enter the correct details.</p>}
          <div className="form-grid scan-fields">
            <label className="field"><span>Vehicle category</span><select aria-label="Vehicle category" value={current.vehicle.itemType} onChange={event => update({ itemType: event.target.value as VehicleItem['itemType'] })}>{(['motorcycle', 'scooter', 'car', 'commercial', 'tractor', 'other'] as const).map(type => <option value={type} key={type}>{type === 'commercial' ? 'Commercial vehicle' : type[0].toUpperCase() + type.slice(1)}</option>)}</select></label>
            {([['make', 'Manufacturer'], ['modelName', 'Model'], ['chassisNo', 'Chassis number'], ['engineNo', 'Engine Number'], ['tempRegNo', 'Registration number (NOC)'], ['colour', 'Colour'], ['cc', 'Capacity (CC)'], ['netWeight', 'Net Wt (KG)'], ['grossWeight', 'Gross Wt (KG)']] as const).map(([key, label]) => <div key={key} className={key === 'chassisNo' || key === 'engineNo' ? 'scan-wide-field' : undefined}><FormField label={label} error={key === 'chassisNo' && current.vehicle.chassisNo ? vinError(current.vehicle.chassisNo, current.vehicle.itemType) : undefined} type={key.endsWith('Weight') ? 'number' : 'text'} min={key.endsWith('Weight') ? 0 : undefined} value={current.vehicle.missingFields?.includes(key) ? '' : (current.vehicle[key] ?? '')} onChange={value => update({ [key]: key.endsWith('Weight') ? Number(value) : key === 'chassisNo' ? value.toUpperCase() : value, ...(key.endsWith('Weight') && value === '' ? { missingFields: [key] } : {}) })} /><small className="field-origin">{current.vehicle.fieldSources?.[key] === 'catalog' ? 'Saved product' : current.vehicle.fieldSources?.[key] === 'manual' ? 'Entered manually' : current.vehicle.fieldSources?.[key] ? 'From RC' : 'Not found · optional for draft'}</small></div>)}
            <MonthYearField label="Manufacturing month / year" value={current.vehicle.manufacturingMonthYear}
              onChange={manufacturingMonthYear => update({ manufacturingMonthYear })} />
            <MonthYearField label="Vehicle registration month / year" value={current.vehicle.registrationMonthYear}
              onChange={registrationMonthYear => update({ registrationMonthYear })} />
            <label className="field"><span>Engine type</span><select aria-label="Engine type" value={normalizeEngineType(current.vehicle.engineType || '')} onChange={event => update({ engineType: event.target.value })}><option value="">Select later</option><option value="PETROL ENGINE">Petrol</option><option value="DIESEL ENGINE">Diesel</option></select></label>
          </div>
          {current.vehicle.engineNo && engineError && <p role="alert" className="field-error">{engineError}</p>}
          <label className="checkbox-field verify-identity"><input type="checkbox" checked={Boolean(current.vehicle.isVerified)} disabled={!current.vehicle.chassisNo.trim() || Boolean(engineError || vinError(current.vehicle.chassisNo, current.vehicle.itemType))} onChange={event => update({ isVerified: event.target.checked })} /><span>I checked the chassis and engine numbers against the RC.</span></label>
          <div className="scan-product">
            <h3>Use a saved product</h3>
            <p className="muted">Fill HS, HSN, rate and freight from the item catalogue.</p>
            <SavedItemPicker key={current.id} label="Saved product" catalog={vehicleCatalog}
              selected={vehicleCatalog.find(item => item.id === current.catalogId)} onSelect={selectProduct} />
            {!current.catalogId && matchCatalog(current.vehicle, vehicleCatalog).map(item => <button className="secondary-button" type="button" key={item.id} onClick={() => selectProduct(item)}>Use suggested: {item.name}</button>)}
          </div>
          <details className="scan-commercial"><summary>Invoice details (optional — can finish later)</summary><div className="form-grid">{([['hsCode', 'HS code'], ['hsnCode', 'HSN code'], ['unitRate', `Unit rate (${currentCase.currency})`], ['freight', `Freight (${currentCase.currency})`]] as const).map(([key, label]) => <FormField key={key} label={label} type={(key === 'hsnCode' || key === 'hsCode') ? 'text' : 'number'} min={0} value={current.vehicle.missingFields?.includes(key) ? '' : (current.vehicle[key] ?? '')} onChange={value => update({ [key]: (key === 'hsnCode' || key === 'hsCode') ? value : Number(value), ...(value === '' ? { missingFields: [key] } : {}) })} />)}</div></details>
        </div>}
      </div>
    </div>
    <footer className="scan-footer"><p>{documents.length ? `${documents.length} vehicle${documents.length === 1 ? '' : 's'} · ${documents.filter(group => group.vehicle.isVerified).length} identities checked` : 'Save incomplete work and finish it later.'}</p><div><button className="secondary-button" type="button" disabled={busy || !documents.length} onClick={() => save(false)}>Save {documents.length > 1 ? 'drafts' : 'draft'}</button><button className="primary-button" type="button" disabled={busy || !identityReady} onClick={() => save(true)}>Verify & add {documents.length > 1 ? `${documents.length} vehicles` : 'vehicle'}</button></div></footer>
  </section></div>;
}
