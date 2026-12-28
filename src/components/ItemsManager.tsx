import type { InvoiceSectionHeading } from '../types/exportTypes';
import { catalogColours, findCatalogItem, uniqueColours } from '../utils/catalogItems';
import { refreshCatalogCodes } from '../utils/catalogCodes';
import { validateEngineNumber, normalizeEngineType } from '../utils/engineValidation';
import { Fragment, useEffect, useRef, useState } from 'react';
import { Pencil, Trash2, Package, X } from 'lucide-react';
import { CatalogItem, ExportCase, ExportItem, VehicleItem, isVehicleItem } from '../types/exportTypes';
import { calculateCaseSummary, calculateItemAmounts, formatCurrency, formatWeight, isValidFreightTotal } from '../utils/calculations';
import { validateChassisNumber, checkDuplicates, vinError } from '../utils/vinValidator';
import { splitEngineDetails } from '../utils/engineDetails';
import { FormField } from './FormField';
import { validateLineItems } from '../utils/invoiceValidation';
import { displayMonthYear, normalizeMonthYear } from '../utils/monthYear';
import { MonthYearField } from './MonthYearField';
import { useInvoiceLineOrder } from './InvoiceLineOrder';

function LineInput({ value, label, numeric = false, min = 0, onSave, validate }: { value: string | number; label: string; numeric?: boolean; min?: number; onSave: (value: string) => void; validate?: (value: string) => string | undefined }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const error = validate?.(text);
  return <><input className="line-input" aria-invalid={Boolean(error)} aria-label={label} placeholder={numeric ? undefined : label.startsWith('Chassis') ? 'Chassis number' : label.startsWith('HS') ? label.split(' line')[0] + ' code' : 'Engine number'} type={numeric ? 'number' : 'text'} min={numeric ? min : undefined} step={numeric ? 'any' : undefined} value={text}
    onFocus={e => { if (numeric && Number(text) === 0) setText(''); e.target.select(); }} onChange={e => setText(e.target.value)}
    onBlur={() => { if (numeric && (!text.trim() || !Number.isFinite(Number(text)) || Number(text) < min)) { setText(String(value)); return; } if (!error && text !== String(value)) onSave(text); }}
    onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setText(String(value)); e.currentTarget.blur(); } }} />{error && <small className="field-error">{error}</small>}</>;
}

function InvoiceColourField({ value, options, onChange }: {
  value: string; options: string[]; onChange: (colour: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  return <div className="field">
    <label className="field">
      <span>Colour</span>
      <select value={adding ? '__new__' : value} onChange={event => {
        const selection = event.target.value;
        setAdding(selection === '__new__');
        onChange(selection === '__new__' ? '' : selection);
      }}>
        <option value="">Select colour</option>
        {options.map(colour => <option key={colour} value={colour}>{colour}</option>)}
        <option value="__new__">+ New colour</option>
      </select>
    </label>
    {adding && <FormField label="New colour" value={value} onChange={onChange} />}
  </div>;
}

export function ItemsManager({ currentCase, onUpdateItems, onEditSectionHeading, onUpdateFreightTotal, onNavigateToCatalog, locked = false, catalog, onSaveColour }: { currentCase: ExportCase; onUpdateItems: (items: ExportItem[] | ((previous: ExportItem[]) => ExportItem[])) => void; onEditSectionHeading: (heading: InvoiceSectionHeading) => void; onUpdateFreightTotal: (total?: number) => void; onNavigateToCatalog: () => void; locked?: boolean; catalog: CatalogItem[]; onSaveColour: (vehicle: VehicleItem, colour: string) => void }) {
  const [draft, setDraft] = useState<ExportItem | null>(null);
  const [selectedIds, setSelected] = useState<string[]>([]);
  const selected = currentCase.items.filter(item => selectedIds.includes(item.id)).map(item => item.id);
  const allSelected = currentCase.items.length > 0 && selected.length === currentCase.items.length;
  const [bulkRate, setBulkRate] = useState('');
  const [bulkFreight, setBulkFreight] = useState('');
  const lineCount = useRef(currentCase.items.length);
  const table = useRef<HTMLTableElement>(null);
  const order = useInvoiceLineOrder(table, (from, to) => onUpdateItems(previous => {
    const index = previous.findIndex(item => item.id === from);
    const destination = previous.findIndex(item => item.id === to);
    if (index < 0 || destination < 0 || index === destination) return previous;
    const reordered = [...previous];
    const [item] = reordered.splice(index, 1);
    reordered.splice(destination, 0, item);
    return reordered;
  }));
  const original = draft && currentCase.items.find(item => item.id === draft.id);
  const invalidDate = draft && isVehicleItem(draft) && (['manufacturingMonthYear', 'registrationMonthYear'] as const).some(key =>
    normalizeMonthYear(draft[key]) === undefined && (!original || !isVehicleItem(original) || draft[key] !== original[key]));
  useEffect(() => {
    if (currentCase.items.length > lineCount.current) {
      const row = table.current?.querySelectorAll<HTMLTableRowElement>('.entry-item').item(currentCase.items.length - 1);
      row?.querySelector<HTMLButtonElement>('.line-name')?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: 'nearest' });
    }
    lineCount.current = currentCase.items.length;
  }, [currentCase.items.length]);
  const refreshedCodes = refreshCatalogCodes(currentCase.items, catalog);
  const changedCodes = refreshedCodes.filter((item, index) => item !== currentCase.items[index]).length;
  const summary = calculateCaseSummary(currentCase);
  const automaticFreight = currentCase.allocatedFreightTotal !== undefined;
  const freightTotal = currentCase.allocatedFreightTotal ?? summary.totalFreight;
  const [freightInput, setFreightInput] = useState(String(freightTotal));
  useEffect(() => setFreightInput(String(freightTotal)), [freightTotal]);
  const validFreightInput = freightInput.trim() !== '' && isValidFreightTotal(Number(freightInput));
  const allocationPending = automaticFreight && freightTotal !== summary.totalFreight;
  const money = (value: number) => formatCurrency(value, currentCase.currencySymbol);
  const duplicates = checkDuplicates(currentCase.items.filter(isVehicleItem).map(v => ({ id: v.id, chassisNo: v.chassisNo, engineNo: v.engineNo })));
  const vin = draft && isVehicleItem(draft) ? validateChassisNumber(draft.chassisNo) : null;
  const draftVinError = draft && isVehicleItem(draft) ? vinError(draft.chassisNo, draft.itemType) : undefined;
  const draftErrors = draft ? validateLineItems([draft]) : [];
  function patchLine(item: ExportItem, patch: Partial<ExportItem>) {
    if (isVehicleItem(item) && 'chassisNo' in patch && patch.chassisNo !== undefined && vinError(patch.chassisNo, item.itemType)) return;
    if (isVehicleItem(item) && (patch.netWeight !== undefined || patch.grossWeight !== undefined)) {
      const weight = patch.netWeight ?? patch.grossWeight;
      patch = { ...patch, netWeight: weight, grossWeight: weight };
    }
    onUpdateItems(previous => previous.map(line => {
      if (line.id !== item.id) return line;
      const updated = { ...line, ...patch } as ExportItem;
      updated.missingFields = line.missingFields?.filter(key => !(key in patch));
      updated.fieldSources = { ...line.fieldSources, ...Object.fromEntries(Object.keys(patch).map(key => [key, 'manual' as const])) };
      if ('engineNo' in patch || 'chassisNo' in patch) updated.isVerified = false;
      updated.amount = Math.round(updated.units * updated.unitRate * 100) / 100;
      return updated;
    }));
  }
  function draftField(key: string, value: string | number, empty = false) {
    if ((key === 'netWeight' || key === 'grossWeight') && draft && isVehicleItem(draft)) {
      setDraft({
        ...draft, netWeight: Number(value), grossWeight: Number(value),
        missingFields: [...(draft.missingFields || []).filter(field => field !== 'netWeight' && field !== 'grossWeight'),
          ...(empty ? ['netWeight', 'grossWeight'] : [])],
      });
      return;
    }
    setDraft(previous => previous && ({ ...previous, [key]: value, missingFields: empty ? [...new Set([...(previous.missingFields || []), key])] : previous.missingFields?.filter(field => field !== key), fieldSources: { ...previous.fieldSources, [key]: 'manual' }, ...(['engineNo', 'chassisNo'].includes(key) ? { isVerified: false } : {}) }));
  }
  function coloursFor(vehicle: VehicleItem) {
    const options = uniqueColours([vehicle.colour, ...catalogColours(findCatalogItem(vehicle, catalog))]);
    return options.map(colour => colour === vehicle.colour.trim() ? vehicle.colour : colour);
  }
  function changeColour(vehicle: VehicleItem, selection: string) {
    const colour = selection === '__new__' ? prompt('Colour of this vehicle')?.trim() : selection;
    if (colour === undefined || (selection === '__new__' && !colour)) return;
    if (selection === '__new__') onSaveColour(vehicle, colour);
    patchLine(vehicle, { colour });
  }
  const sectionHeadings = currentCase.sectionHeadings ?? [];
  function headingLabel(heading: InvoiceSectionHeading) {
    return locked ? heading.title : <button type="button" className="text-button"
      aria-label={'Edit section heading ' + heading.title} onClick={() => onEditSectionHeading(heading)}>
      {heading.title} <Pencil size={14} aria-hidden="true" />
    </button>;
  }
  return <div className="page-content">
    <div className="line-summary"><div><span>Line items</span><strong>{currentCase.items.length}</strong></div><div><span>Net / gross weight</span><strong>{formatWeight(summary.totalNetWeight)} / {formatWeight(summary.totalGrossWeight)} kg</strong></div><div><span>Total CNF value</span><strong>{money(summary.cnfTotal)} <small>{currentCase.currency}</small></strong></div></div>
    {!locked && <section className="surface freight-allocation" aria-labelledby="freight-allocation-title">
      <div className="freight-allocation-summary">
        <h2 id="freight-allocation-title">Freight allocation</h2>
        <p className="muted">Total FOB <strong>{money(summary.fobAmount)}</strong></p>
        {automaticFreight && summary.fobAmount > 0 && <p className="muted">Freight per dollar <strong>{(freightTotal / summary.fobAmount).toFixed(6)}</strong></p>}
      </div>
      <form className="freight-allocation-form" onSubmit={event => {
        event.preventDefault();
        if (!validFreightInput) return;
        onUpdateFreightTotal(Number(freightInput));
        setFreightInput(String(Math.round(Number(freightInput) * 100) / 100));
        setBulkFreight('');
      }}>
        <FormField label={`Total freight (${currentCase.currency})`} type="number" min={0}
          value={freightInput} onChange={setFreightInput} />
        <button type="submit" className="primary-button" disabled={!validFreightInput}>
          {automaticFreight ? 'Update total freight' : 'Allocate freight'}
        </button>
        {automaticFreight && <button type="button" className="text-button" onClick={() => onUpdateFreightTotal(undefined)}>Use line freight</button>}
      </form>
      {allocationPending && <p className="field-error" role="alert">Enter item rates and quantities to allocate {money(freightTotal)} freight.</p>}
    </section>}
    {locked && <div className="info-panel mb-5 lock-panel">
      <p><strong>Issued document set.</strong> To make changes, open the three-dot menu in the invoice register and choose Create corrected draft.</p>
    </div>}
    {!locked && changedCodes > 0 && <div className="info-panel mb-5 lock-panel"><span>Saved items have different HS / HSN codes for {changedCodes} invoice line{changedCodes === 1 ? '' : 's'}. Update this invoice to use those codes.</span><button type="button" className="secondary-button" onClick={() => onUpdateItems(refreshedCodes)}>Update codes from saved items</button></div>}
    {(duplicates.duplicateChassis || duplicates.duplicateEngine) && <p role="alert" className="info-panel mb-5">{duplicates.message} Review the chassis and engine numbers before printing.</p>}
    {!locked && selected.length > 0 && <div className="bulk-edit-bar"><strong>{selected.length} lines selected</strong><FormField label="Apply unit rate" type="number" min={0} value={bulkRate} onChange={setBulkRate} />{!automaticFreight && <FormField label="Apply line freight" type="number" min={0} value={bulkFreight} onChange={setBulkFreight} />}<button className="secondary-button" type="button" disabled={(!bulkRate && (automaticFreight || !bulkFreight)) || [bulkRate, automaticFreight ? '' : bulkFreight].some(value => value && (!Number.isFinite(Number(value)) || Number(value) < 0))} onClick={() => { const patch = { ...(bulkRate !== '' ? { unitRate: Number(bulkRate) } : {}), ...(!automaticFreight && bulkFreight !== '' ? { freight: Number(bulkFreight) } : {}) }; onUpdateItems(previous => previous.map(item => selected.includes(item.id) ? { ...item, ...patch, amount: item.units * (patch.unitRate ?? item.unitRate), missingFields: item.missingFields?.filter(field => !(field in patch)) } : item)); setSelected([]); setBulkRate(''); setBulkFreight(''); }}>Apply to {selected.length} lines</button><button className="text-button" onClick={() => setSelected([])}>Cancel</button><p className="muted">Only the selected fields change; saved product defaults stay the same.</p></div>}
    <div className="surface">
      <div className="table-toolbar">
        <h2 id="invoice-lines-title" className="font-semibold text-sm">Invoice line items</h2>
        {!locked && currentCase.items.length > 0 && <label className="select-all-lines">
          <input type="checkbox" aria-label="Select all items" checked={allSelected}
            ref={element => { if (element) element.indeterminate = selected.length > 0 && !allSelected; }}
            onChange={event => setSelected(event.target.checked ? currentCase.items.map(item => item.id) : [])} />
          <span>Select all</span>
        </label>}
        {!locked && <span className="muted">Changes are saved to this invoice</span>}
      </div>
      {currentCase.items.length > 0 && <div className="entry-table-wrap">
        <table ref={table} className="data-table entry-table" aria-labelledby="invoice-lines-title">
          <colgroup>
            <col className="entry-item-col" />
            <col className="entry-count-col" /><col className="entry-count-col" />
            <col className="entry-weight-col" /><col className="entry-weight-col" />
            <col className="entry-money-col" /><col className="entry-money-col" />
            <col className="entry-amount-col" />
            {!locked && <col className="entry-actions-col" />}
          </colgroup>
          <thead><tr>
            <th scope="col">Item</th><th scope="col">Qty</th><th scope="col">Boxes</th>
            <th scope="col">Net (kg)</th><th scope="col">Gross (kg)</th>
            <th scope="col">Unit rate</th><th scope="col">Freight</th><th scope="col">Amount</th>
            {!locked && <th scope="col"><span className="sr-only">Actions</span></th>}
          </tr></thead>
          <tbody>{currentCase.items.map((item, index) => {
            const line = index + 1;
            const vehicle = isVehicleItem(item);
            const name = (vehicle ? item.modelName : item.description) || (vehicle ? 'Unnamed vehicle draft' : 'Unnamed spare draft');
            const needsReview = item.isVerified === false || Boolean(item.missingFields?.length);
            const edit = () => setDraft(vehicle ? {
              ...item, ...splitEngineDetails(item.cc, item.engineType),
              manufacturingMonthYear: displayMonthYear(item.manufacturingMonthYear),
              registrationMonthYear: displayMonthYear(item.registrationMonthYear),
            } : { ...item });
            return <Fragment key={item.id}>
              {sectionHeadings.filter(heading => heading.beforeItemId === item.id).map(heading =>
                <tr key={heading.id} className="entry-section-heading">
                  <td colSpan={locked ? 8 : 9}>{headingLabel(heading)}</td>
                </tr>)}
              <tr className="entry-item" data-line-id={item.id} data-dragging={order.dragging === item.id} data-drop-target={order.target === item.id}>
                <th scope="row" className="entry-item-name">
                  <div className="line-product">
                    {!locked && currentCase.items.length > 1 && order.handle(item, line, currentCase.items[index - 1], currentCase.items[index + 1])}
                    <span className="line-number">{line}</span>
                    {!locked && <input type="checkbox" aria-label={`Select line ${line}`} checked={selected.includes(item.id)}
                      onChange={event => setSelected(previous => event.target.checked ? [...previous, item.id] : previous.filter(id => id !== item.id))} />}
                    {locked ? <span className="line-name">{name}</span> : <button type="button" className="line-name" onClick={edit}>{name}</button>}
                  </div>
                  {needsReview && <span className="status-badge entry-review">Needs review</span>}
                </th>
                <td data-label="Qty">
                  {locked ? <span className="entry-value">{item.units}</span> : <LineInput numeric min={1} value={item.units}
                    label={`Quantity line ${line}`} onSave={value => patchLine(item, { units: Number(value) })} />}
                </td>
                <td data-label="Boxes">
                  {vehicle ? <span className="entry-value entry-na">—</span> : locked
                    ? <span className="entry-value">{item.boxCount}</span>
                    : <LineInput numeric value={item.boxCount} label={`Boxes line ${line}`} onSave={value => patchLine(item, { boxCount: Number(value) })} />}
                </td>
                {([
                  ['netWeight', 'Net (kg)', 'Net weight'], ['grossWeight', 'Gross (kg)', 'Gross weight'],
                  ['unitRate', 'Unit rate', 'Rate'], ['freight', 'Freight', 'Freight'],
                ] as const).map(([key, title, label]) => <td key={key} data-label={title}>
                  {(locked || (automaticFreight && key === 'freight')) ? <span className="entry-value">{key === 'netWeight' || key === 'grossWeight' ? formatWeight(item[key]) : money(item[key])}</span>
                    : <LineInput numeric value={item.missingFields?.includes(key) ? '' : item[key]}
                      label={`${label} line ${line}`} onSave={value => patchLine(item, { [key]: Number(value) })} />}
                </td>)}
                <td data-label="Amount" className="entry-amount"><span className="entry-value">{money(calculateItemAmounts(item).amount)}</span></td>
                {!locked && <td className="line-actions-cell"><div className="row-actions">
                  <button type="button" title="Edit all details" aria-label={`Edit line ${item.id}`} onClick={edit}><Pencil size={16} /></button>
                  <button type="button" title="Remove line" aria-label={`Remove line ${item.id}`} onClick={() => {
                    if (confirm('Remove this item from the invoice?')) onUpdateItems(previous => previous.filter(other => other.id !== item.id));
                  }}><Trash2 size={16} /></button>
                </div></td>}
              </tr>
              <tr className="entry-detail-row" data-line-id={item.id} data-dragging={order.dragging === item.id} data-drop-target={order.target === item.id}>
                <td colSpan={locked ? 8 : 9}>
                  <div className={`entry-details ${vehicle ? 'entry-vehicle-details' : ''}`} aria-label={`Details for line ${line}`}>
                    <label className="entry-detail-field"><span>HS code</span>
                      {locked ? <span>{item.hsCode || '—'}</span> : <LineInput value={item.hsCode || ''}
                        label={`HS line ${line}`} onSave={value => patchLine(item, { hsCode: value })} />}
                    </label>
                    <label className="entry-detail-field"><span>HSN code</span>
                      {locked ? <span>{item.hsnCode || '—'}</span> : <LineInput value={item.hsnCode}
                        label={`HSN line ${line}`} onSave={value => patchLine(item, { hsnCode: value })} />}
                    </label>
                    {vehicle && <>
                      <label className="entry-detail-field"><span>Chassis number</span>
                        {locked ? <span>{item.chassisNo || '—'}</span> : <LineInput value={item.chassisNo}
                          label={`Chassis line ${line}`} validate={value => vinError(value.toUpperCase(), item.itemType)} onSave={value => patchLine(item, { chassisNo: value.toUpperCase() })} />}
                      </label>
                      <label className="entry-detail-field"><span>Engine number</span>
                        {locked ? <span>{item.engineNo || '—'}</span> : <LineInput value={item.engineNo}
                          label={`Engine number line ${line}`} onSave={value => patchLine(item, { engineNo: value.toUpperCase() })} />}
                      </label>
                      <label className="entry-detail-field entry-detail-colour"><span>Colour</span>
                        {locked ? <span>{item.colour || '—'}</span> : <select className="line-input" aria-label={`Colour line ${line}`}
                          value={item.colour} onChange={event => changeColour(item, event.target.value)}>
                          <option value="">Select colour</option>
                          {coloursFor(item).map(colour => <option key={colour} value={colour}>{colour}</option>)}
                          <option value="__new__">+ New colour</option>
                        </select>}
                      </label>
                    </>}
                  </div>
                </td>
              </tr>
            </Fragment>;
          })}</tbody>
        </table>
      </div>}
      {!currentCase.items.length && <div className="empty-state"><Package size={30} /><h3>No line items yet</h3><p>Choose a saved item above to start the invoice.</p><button className="secondary-button" onClick={onNavigateToCatalog}>Manage saved items</button></div>}
    </div>
    {sectionHeadings.filter(heading => !heading.beforeItemId).map(heading =>
      <div key={heading.id} className="entry-section-heading pending-section-heading">
        {headingLabel(heading)}
      </div>)}
    {!locked && draft && <div className="modal-backdrop"><form className="modal-card" role="dialog" aria-modal="true" aria-labelledby="line-item-title" onSubmit={e => { e.preventDefault(); if (invalidDate || draftVinError) return; if (isVehicleItem(draft) && draft.colour.trim()) onSaveColour(draft, draft.colour.trim()); onUpdateItems(previous => previous.map(item => item.id === draft.id ? { ...draft, ...(isVehicleItem(draft) ? { ...splitEngineDetails(draft.cc, draft.engineType), colour: draft.colour.trim(), manufacturingMonthYear: displayMonthYear(draft.manufacturingMonthYear), registrationMonthYear: displayMonthYear(draft.registrationMonthYear) } : {}), amount: Math.round(draft.units * draft.unitRate * 100) / 100, isVerified: draft.isVerified !== false && !draftErrors.length } : item)); setDraft(null); }}>
      <div className="section-heading"><h2 id="line-item-title">Edit invoice item</h2><button className="icon-button" type="button" aria-label="Close" onClick={() => setDraft(null)}><X size={20} /></button></div><div className="form-grid">
        {isVehicleItem(draft) ? <>
          <FormField label="Model" value={draft.modelName} onChange={modelName => setDraft({ ...draft, modelName })} /><FormField label="Make" value={draft.make} onChange={make => setDraft({ ...draft, make })} />
          <FormField label="Chassis number" error={draftVinError} value={draft.chassisNo} onChange={chassisNo => draftField('chassisNo', chassisNo.toUpperCase())} /><FormField label="Engine number" value={draft.engineNo} onChange={engineNo => draftField('engineNo', engineNo.toUpperCase())} />
          <MonthYearField label="Manufacturing month / year" value={draft.manufacturingMonthYear} onChange={manufacturingMonthYear => setDraft({ ...draft, manufacturingMonthYear })} /><MonthYearField label="Vehicle registration month / year" value={draft.registrationMonthYear || ''} onChange={registrationMonthYear => setDraft({ ...draft, registrationMonthYear })} /><InvoiceColourField value={draft.colour} options={coloursFor(draft)} onChange={colour => draftField('colour', colour)} /><FormField label="CC" value={draft.cc} onChange={cc => setDraft({ ...draft, cc })} /><label className="field"><span>Engine type</span><select aria-label="Engine type" value={normalizeEngineType(draft.engineType || '')} onChange={e => setDraft({ ...draft, engineType: e.target.value })}><option value="">Select fuel</option><option value="PETROL ENGINE">Petrol</option><option value="DIESEL ENGINE">Diesel</option></select></label><FormField label="Temporary registration mark (NOC only)" value={draft.tempRegNo || ''} onChange={tempRegNo => setDraft({ ...draft, tempRegNo })} />
        </> : <><FormField label="Description" required value={draft.description} onChange={description => setDraft({ ...draft, description })} /><FormField label="Box count" type="number" min={0} value={draft.boxCount} onChange={value => setDraft({ ...draft, boxCount: Number(value) })} /><FormField label="Package dimensions" value={draft.packageDimensions || ''} onChange={packageDimensions => setDraft({ ...draft, packageDimensions })} /></>}
        <FormField label="HS code" hint="Shown on proforma and final export documents." value={draft.hsCode || ''} onChange={hsCode => draftField('hsCode', hsCode)} /><FormField label="HSN code" hint="Indian code, shown on customs documents." value={draft.hsnCode} onChange={hsnCode => draftField('hsnCode', hsnCode)} />
        {([['units', 'Quantity'], ['unitRate', `Unit rate (${currentCase.currency})`], ['freight', `Total freight (${currentCase.currency})`], ['netWeight', `Net weight per ${isVehicleItem(draft) ? 'vehicle' : 'piece'} (kg)`], ['grossWeight', `Gross weight per ${isVehicleItem(draft) ? 'vehicle' : 'piece'} (kg)`]] as const).filter(([key]) => !automaticFreight || key !== 'freight').map(([key, label]) => <FormField key={key} label={label} type="number" min={key === 'units' ? 1 : 0} value={draft.missingFields?.includes(key) ? '' : draft[key]} onChange={value => draftField(key, Number(value), value === '')} />)}
      </div>{isVehicleItem(draft) && <label className="checkbox-field verify-identity"><input type="checkbox" checked={draft.isVerified !== false} disabled={!draft.chassisNo.trim() || Boolean(validateEngineNumber(draft.engineNo))} onChange={event => setDraft({ ...draft, isVerified: event.target.checked })} /><span>I checked chassis and engine numbers against the RC.</span></label>}{vin && vin.warnings.length > 0 && <div className="info-panel">{vin.warnings.join(' ')}</div>}{draftErrors.length > 0 && <div className="info-panel" role="alert">{draftErrors.join(' ')}</div>}<p className="muted">Amount is calculated as (quantity × unit rate) + freight. Freight is a line total. Weights are per unit and multiplied by quantity.</p><div className="form-actions"><button type="button" className="secondary-button" onClick={() => setDraft(null)}>Cancel</button><button type="submit" className="primary-button" disabled={Boolean(invalidDate || draftVinError)}>{draftErrors.length || draft.missingFields?.length ? 'Save draft' : 'Save line item'}</button></div>
    </form></div>}
  </div>;
}
