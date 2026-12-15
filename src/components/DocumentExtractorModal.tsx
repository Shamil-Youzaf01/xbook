import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, FileScan, UploadCloud, X } from 'lucide-react';
import type { CatalogItem, ExportCase, VehicleItem } from '../types/exportTypes';
import { isVehicleItem } from '../types/exportTypes';
import { validateEngineNumber, normalizeEngineType } from '../utils/engineValidation';
import { applyCatalog, matchCatalog, scanGroup, suggestScanGroups, type ScanGroup, type ScanPage } from '../utils/scanReview';
import { checkDuplicates } from '../utils/vinValidator';
import { FormField } from './FormField';
import { RcDocumentPreview } from './RcDocumentPreview';
import { SavedItemPicker } from './SavedItemPicker';

export function DocumentExtractorModal({ isOpen, onClose, currentCase, catalog, onAddExtractedVehicles }: {
  isOpen: boolean; onClose: () => void; currentCase: ExportCase; catalog: CatalogItem[];
  onAddExtractedVehicles: (vehicles: VehicleItem[]) => void;
}) {
  const controller = useRef<AbortController | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [pages, setPages] = useState<ScanPage[]>([]);
  const [groups, setGroups] = useState<ScanGroup[]>([]);
  const [active, setActive] = useState(0);
  const [sourcePage, setSourcePage] = useState<number | undefined>();
  const [mobilePanel, setMobilePanel] = useState<'source' | 'review'>('review');
  const current = groups[active];
  const vehicleCatalog = useMemo(() => catalog.filter(item => item.itemType !== 'spare'), [catalog]);
  useEffect(() => () => controller.current?.abort(), []);

  function requestClose() {
    if ((groups.length || busy) && !window.confirm('Close this scan? Vehicles you have not added will be discarded.')) return;
    controller.current?.abort(); onClose();
  }

  function update(patch: Partial<VehicleItem>) {
    setGroups(previous => previous.map((group, index) => index !== active ? group : {
      ...group, vehicle: { ...group.vehicle, ...patch,
        isVerified: 'isVerified' in patch ? patch.isVerified : 'chassisNo' in patch || 'engineNo' in patch ? false : group.vehicle.isVerified,
        missingFields: [...new Set([...(group.vehicle.missingFields || []).filter(key => !(key in patch)), ...(patch.missingFields || [])])],
        fieldSources: { ...group.vehicle.fieldSources, ...Object.fromEntries(Object.keys(patch).map(key => [key, 'manual' as const])) },
      },
    }));
  }

  async function upload(event: React.ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0]; event.target.value = '';
    if (!selected || busy) return;
    if (selected.size > 25 * 1024 * 1024) { setError('Choose a document no larger than 25 MB.'); return; }
    if (!/\.(png|jpe?g|webp|pdf)$/i.test(selected.name)) { setError('Choose a PNG, JPEG, WebP image or PDF.'); return; }
    controller.current?.abort();
    const scan = new AbortController(); controller.current = scan;
    setFile(selected); setSourcePage(undefined); setGroups([]); setPages([]); setActive(0); setError(''); setBusy(true); setProgress('Preparing private OCR…');
    try {
      const { scanRc } = await import('../utils/browserOcr');
      const result = await scanRc(selected, setProgress, scan.signal);
      if (scan.signal.aborted) return;
      setPages(result.pages); setGroups(suggestScanGroups(result.pages, selected.name));
      if (!result.text.trim()) setError('No readable text found. Save a draft and enter details manually.');
      setMobilePanel('review');
    } catch (reason) {
      if (!scan.signal.aborted) setError(reason instanceof Error ? reason.message : 'Scanning failed. Try a clearer scan or enter details manually.');
    } finally { if (!scan.signal.aborted) setBusy(false); }
  }

  const engineError = current ? validateEngineNumber(current.vehicle.engineNo) : null;
  const identityReady = groups.length > 0 && groups.every(group => group.vehicle.isVerified && group.vehicle.chassisNo.trim() && !validateEngineNumber(group.vehicle.engineNo));
  function save(verified: boolean) {
    if (verified && !identityReady) { setError('Check the chassis and engine numbers for each vehicle, or save drafts to finish later.'); return; }
    const vehicles = groups.map(group => ({ ...group.vehicle, isVerified: verified, amount: group.vehicle.units * group.vehicle.unitRate }));
    const duplicates = checkDuplicates([...currentCase.items.filter(isVehicleItem), ...vehicles]);
    if (duplicates.message) { setError(duplicates.message); return; }
    onAddExtractedVehicles(vehicles); onClose();
  }
  function selectProduct(item?: CatalogItem) {
    if (!item) return;
    setGroups(previous => previous.map((group, index) => index === active ? applyCatalog(group, item) : group));
  }
  function split() {
    if (!current) return;
    setGroups(previous => [...previous.slice(0, active), ...current.pages.map(number => scanGroup(pages.filter(page => page.number === number), file?.name || 'Scan')), ...previous.slice(active + 1)]);
  }
  function merge() {
    if (!current || !groups[active + 1]) return;
    const numbers = [...current.pages, ...groups[active + 1].pages];
    setGroups(previous => [...previous.slice(0, active), scanGroup(pages.filter(page => numbers.includes(page.number)), file?.name || 'Scan'), ...previous.slice(active + 2)]);
  }

  if (!isOpen) return null;
  return <div className="modal-backdrop scan-backdrop"><section role="dialog" aria-modal="true" aria-labelledby="scan-title" className="scan-workspace">
    <header className="scan-header"><div><p className="eyebrow">PRIVATE DOCUMENT SCANNING</p><h2 id="scan-title">Scan, review, add vehicles</h2><p className="muted">The RC stays on this device. Add pricing and HSN from saved products or finish them later.</p></div><button type="button" className="icon-button" aria-label="Close document extraction" onClick={requestClose}><X /></button></header>
    <div className="scan-toolbar">
      <label className="primary-button"><UploadCloud size={17} />Upload RC / PDF<input type="file" aria-label="Upload RC or PDF" accept="image/png,image/jpeg,image/webp,application/pdf" disabled={busy} onChange={upload} className="sr-only" /></label>
      <button type="button" className="secondary-button" disabled={busy} onClick={() => {
        setGroups([scanGroup([], 'Manual entry')]);
        setActive(0);
        setMobilePanel('review');
        setError('');
      }}>Enter manually</button>
      <span className="muted">Up to 25 pages · 25 MB</span>
      <span className="scan-file-name">{file?.name}</span>
    </div>
    <div className="scan-mobile-tabs"><button type="button" aria-pressed={mobilePanel === 'review'} onClick={() => setMobilePanel('review')}>Review vehicles {groups.length > 0 && `(${groups.length})`}</button><button type="button" aria-pressed={mobilePanel === 'source'} onClick={() => setMobilePanel('source')}>View source</button></div>
    <div className="scan-panels">
      <div className={'scan-source ' + (mobilePanel !== 'source' ? 'scan-mobile-hidden' : '')}><RcDocumentPreview file={file} requestedPage={sourcePage} />{pages.length > 0 && <details className="scan-raw"><summary>Recognized text</summary><pre>{pages.filter(page => !current || current.pages.includes(page.number)).map(page => `Page ${page.number}\n${page.text}`).join('\n')}</pre></details>}</div>
      <div className={'scan-review ' + (mobilePanel !== 'review' ? 'scan-mobile-hidden' : '')}>
        {error && <p role="alert" className="storage-error">{error}</p>}
        {busy ? <div className="scan-empty" role="status"><FileScan size={36} /><h3>Reading your document</h3><p>{progress}</p><p className="muted">Switch to View source while scanning.</p></div> : !current ? <div className="scan-empty"><FileScan size={40} /><h3>Start with an RC</h3><p>Upload a document to extract vehicle details. Nothing is added until you save.</p></div> : <>
          {current.pages.length > 0 && <>
            <div className="scan-vehicle-tabs" aria-label="Scanned vehicles">{groups.map((group, index) => <button type="button" aria-pressed={index === active} key={group.id} onClick={() => { setActive(index); setSourcePage(group.pages[0]); }}>{group.vehicle.isVerified && <Check size={14} />}Vehicle {index + 1}<small>Pages {group.pages.join(', ')}</small></button>)}</div>
            <div className="scan-group-tools"><span className="muted">Check suggested page groups.</span><button type="button" className="text-button" disabled={current.pages.length < 2} onClick={split}>Split into pages</button><button type="button" className="text-button" disabled={active === groups.length - 1} onClick={merge}>Combine with next</button>{groups.length > 1 && <button type="button" className="text-button" onClick={() => { setGroups(previous => previous.filter((_, index) => index !== active)); setActive(0); }}>Remove vehicle</button>}</div>
          </>}
          <div className="scan-section-heading"><h3>Vehicle identity</h3>{current.pages.length > 0 && <span className="source-tag">From RC · check against source</span>}</div>
          <div className="form-grid scan-fields">
            <label className="field"><span>Vehicle category</span><select aria-label="Vehicle category" value={current.vehicle.itemType} onChange={event => update({ itemType: event.target.value as VehicleItem['itemType'] })}>{(['motorcycle', 'scooter', 'car', 'commercial', 'tractor', 'other'] as const).map(type => <option value={type} key={type}>{type === 'commercial' ? 'Commercial vehicle' : type[0].toUpperCase() + type.slice(1)}</option>)}</select></label>
            {([['make', 'Manufacturer'], ['modelName', 'Model'], ['chassisNo', 'Chassis number'], ['engineNo', 'Engine Number'], ['manufacturingMonthYear', 'Manufacturing month / year'], ['registrationMonthYear', 'Vehicle registration month / year'], ['tempRegNo', 'Registration number (NOC)'], ['colour', 'Colour'], ['cc', 'Capacity (CC)'], ['netWeight', 'Net Wt (KG)'], ['grossWeight', 'Gross Wt (KG)']] as const).map(([key, label]) => <div key={key} className={key === 'chassisNo' || key === 'engineNo' ? 'scan-wide-field' : undefined}><FormField label={label} type={key.endsWith('Weight') ? 'number' : 'text'} min={key.endsWith('Weight') ? 0 : undefined} value={current.vehicle.missingFields?.includes(key) ? '' : (current.vehicle[key] ?? '')} onChange={value => update({ [key]: key.endsWith('Weight') ? Number(value) : value, ...(key.endsWith('Weight') && value === '' ? { missingFields: [key] } : {}) })} /><small className="field-origin">{current.vehicle.fieldSources?.[key] === 'catalog' ? 'Saved product' : current.vehicle.fieldSources?.[key] === 'manual' ? 'Entered manually' : current.vehicle.fieldSources?.[key] ? 'From RC' : 'Not found · optional for draft'}</small></div>)}
            <label className="field"><span>Engine type</span><select aria-label="Engine type" value={normalizeEngineType(current.vehicle.engineType || '')} onChange={event => update({ engineType: event.target.value })}><option value="">Select later</option><option value="PETROL ENGINE">Petrol</option><option value="DIESEL ENGINE">Diesel</option></select></label>
          </div>
          {current.vehicle.engineNo && engineError && <p role="alert" className="field-error">{engineError}</p>}
          <label className="checkbox-field verify-identity"><input type="checkbox" checked={Boolean(current.vehicle.isVerified)} disabled={!current.vehicle.chassisNo.trim() || Boolean(engineError)} onChange={event => update({ isVerified: event.target.checked })} /><span>I checked the chassis and engine numbers against the RC.</span></label>
          <div className="scan-product">
            <h3>Use a saved product</h3>
            <p className="muted">Fill HS, HSN, rate and freight from the item catalogue.</p>
            <SavedItemPicker key={current.id} label="Saved product" catalog={vehicleCatalog}
              selected={vehicleCatalog.find(item => item.id === current.catalogId)} onSelect={selectProduct} />
            {!current.catalogId && matchCatalog(current.vehicle, vehicleCatalog).map(item => <button className="secondary-button" type="button" key={item.id} onClick={() => selectProduct(item)}>Use suggested: {item.name}</button>)}
          </div>
          <details className="scan-commercial"><summary>Invoice details (optional — can finish later)</summary><div className="form-grid">{([['hsCode', 'HS code'], ['hsnCode', 'HSN code'], ['unitRate', `Unit rate (${currentCase.currency})`], ['freight', `Freight (${currentCase.currency})`]] as const).map(([key, label]) => <FormField key={key} label={label} type={(key === 'hsnCode' || key === 'hsCode') ? 'text' : 'number'} min={0} value={current.vehicle.missingFields?.includes(key) ? '' : (current.vehicle[key] ?? '')} onChange={value => update({ [key]: (key === 'hsnCode' || key === 'hsCode') ? value : Number(value), ...(value === '' ? { missingFields: [key] } : {}) })} />)}</div></details>
        </>}
      </div>
    </div>
    <footer className="scan-footer"><p>{groups.length ? `${groups.length} vehicle${groups.length === 1 ? '' : 's'} · ${groups.filter(group => group.vehicle.isVerified).length} identities checked` : 'Save incomplete work and finish it later.'}</p><div><button className="secondary-button" type="button" disabled={busy || !groups.length} onClick={() => save(false)}>Save {groups.length > 1 ? 'drafts' : 'draft'}</button><button className="primary-button" type="button" disabled={busy || !identityReady} onClick={() => save(true)}>Verify & add {groups.length > 1 ? `${groups.length} vehicles` : 'vehicle'}</button></div></footer>
  </section></div>;
}
