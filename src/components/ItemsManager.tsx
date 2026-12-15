import { catalogColours, findCatalogItem, uniqueColours } from '../utils/catalogItems';
import { refreshCatalogCodes } from '../utils/catalogCodes';
import { validateEngineNumber, normalizeEngineType } from '../utils/engineValidation';
import { useEffect, useRef, useState } from 'react';
import { Pencil, Trash2, Package, X } from 'lucide-react';
import { CatalogItem, ExportCase, ExportItem, VehicleItem, isVehicleItem } from '../types/exportTypes';
import { calculateCaseSummary, calculateItemAmounts, formatCurrency, formatWeight } from '../utils/calculations';
import { validateChassisNumber, checkDuplicates } from '../utils/vinValidator';
import { splitEngineDetails } from '../utils/engineDetails';
import { FormField } from './FormField';
import { validateLineItems } from '../utils/invoiceValidation';

function LineInput({ value, label, numeric = false, min = 0, onSave }: { value: string | number; label: string; numeric?: boolean; min?: number; onSave: (value: string) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  return <input className="line-input" aria-label={label} placeholder={numeric ? undefined : label.startsWith('Chassis') ? 'Chassis number' : label.startsWith('HS') ? label.split(' line')[0] + ' code' : 'Engine number'} type={numeric ? 'number' : 'text'} min={numeric ? min : undefined} step={numeric ? 'any' : undefined} value={text}
    onFocus={e => { if (numeric && Number(text) === 0) setText(''); e.target.select(); }} onChange={e => setText(e.target.value)}
    onBlur={() => { if (numeric && (!text.trim() || !Number.isFinite(Number(text)) || Number(text) < min)) { setText(String(value)); return; } if (text !== String(value)) onSave(text); }}
    onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setText(String(value)); e.currentTarget.blur(); } }} />;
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

export function ItemsManager({ currentCase, onUpdateItems, onNavigateToCatalog, locked = false, onUnlock, catalog, onSaveColour }: { currentCase: ExportCase; onUpdateItems: (items: ExportItem[]) => void; onNavigateToCatalog: () => void; locked?: boolean; onUnlock?: () => void; catalog: CatalogItem[]; onSaveColour: (vehicle: VehicleItem, colour: string) => void }) {
  const [draft, setDraft] = useState<ExportItem | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkRate, setBulkRate] = useState('');
  const [bulkFreight, setBulkFreight] = useState('');
  const lineCount = useRef(currentCase.items.length);
  useEffect(() => {
    if (currentCase.items.length > lineCount.current) {
      const inputs = document.querySelectorAll<HTMLInputElement>('.entry-table tbody tr:last-child input');
      inputs[0]?.focus();
      document.querySelector('.entry-table tbody tr:last-child')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    lineCount.current = currentCase.items.length;
  }, [currentCase.items.length]);
  const refreshedCodes = refreshCatalogCodes(currentCase.items, catalog);
  const changedCodes = refreshedCodes.filter((item, index) => item !== currentCase.items[index]).length;
  const summary = calculateCaseSummary(currentCase);
  const money = (value: number) => formatCurrency(value, currentCase.currencySymbol);
  const duplicates = checkDuplicates(currentCase.items.filter(isVehicleItem).map(v => ({ id: v.id, chassisNo: v.chassisNo, engineNo: v.engineNo })));
  const vin = draft && isVehicleItem(draft) ? validateChassisNumber(draft.chassisNo) : null;
  const draftErrors = draft ? validateLineItems([draft]) : [];
  function patchLine(item: ExportItem, patch: Partial<ExportItem>) {
    const updated = { ...item, ...patch } as ExportItem;
    updated.missingFields = item.missingFields?.filter(key => !(key in patch));
    updated.fieldSources = { ...item.fieldSources, ...Object.fromEntries(Object.keys(patch).map(key => [key, 'manual' as const])) };
    if ('engineNo' in patch || 'chassisNo' in patch) updated.isVerified = false;
    updated.amount = Math.round(updated.units * updated.unitRate * 100) / 100;
    onUpdateItems(currentCase.items.map(line => line.id === item.id ? updated : line));
  }
  function draftField(key: string, value: string | number, empty = false) {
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
  return <div className="page-content">
    <div className="line-summary"><div><span>Line items</span><strong>{currentCase.items.length}</strong></div><div><span>Net / gross weight</span><strong>{formatWeight(summary.totalNetWeight)} / {formatWeight(summary.totalGrossWeight)} kg</strong></div><div><span>Total CNF value</span><strong>{money(summary.cnfTotal)} <small>{currentCase.currency}</small></strong></div></div>
    {locked && <div role="status" className="info-panel mb-5 lock-panel"><span><strong>Issued document set.</strong> Start a corrected draft to make changes while keeping earlier versions intact.</span><span className="muted">Use ?Create corrected draft? above to edit.</span></div>}
    {!locked && changedCodes > 0 && <div className="info-panel mb-5 lock-panel"><span>Saved items have different HS / HSN codes for {changedCodes} invoice line{changedCodes === 1 ? '' : 's'}. Update this invoice to use those codes.</span><button type="button" className="secondary-button" onClick={() => onUpdateItems(refreshedCodes)}>Update codes from saved items</button></div>}
    {(duplicates.duplicateChassis || duplicates.duplicateEngine) && <p role="alert" className="info-panel mb-5">{duplicates.message} Review the chassis and engine numbers before printing.</p>}
    {!locked && selected.length > 0 && <div className="bulk-edit-bar"><strong>{selected.length} lines selected</strong><FormField label="Apply unit rate" type="number" min={0} value={bulkRate} onChange={setBulkRate} /><FormField label="Apply line freight" type="number" min={0} value={bulkFreight} onChange={setBulkFreight} /><button className="secondary-button" type="button" disabled={(!bulkRate && !bulkFreight) || [bulkRate, bulkFreight].some(value => value && (!Number.isFinite(Number(value)) || Number(value) < 0))} onClick={() => { const patch = { ...(bulkRate !== '' ? { unitRate: Number(bulkRate) } : {}), ...(bulkFreight !== '' ? { freight: Number(bulkFreight) } : {}) }; onUpdateItems(currentCase.items.map(item => selected.includes(item.id) ? { ...item, ...patch, amount: item.units * (patch.unitRate ?? item.unitRate), missingFields: item.missingFields?.filter(field => !(field in patch)) } : item)); setSelected([]); setBulkRate(''); setBulkFreight(''); }}>Apply to {selected.length} lines</button><button className="text-button" onClick={() => setSelected([])}>Cancel</button><p className="muted">Only the selected fields change; saved product defaults stay the same.</p></div>}
    <div className="surface"><div className="table-toolbar"><h2 className="font-semibold text-sm">Invoice line items</h2><span className="muted">{locked ? 'Read-only after Customs documents are created' : 'Changes are saved to this invoice'}</span></div><div className="overflow-x-auto"><table className="data-table entry-table"><thead><tr><th>Product / shipment details</th><th>Quantity / boxes</th><th>Weight per unit (kg)<span className="weight-column-hint">Net / gross</span></th><th>Unit rate</th><th>Freight</th><th>Amount</th>{!locked && <th className="line-actions-heading"><span className="sr-only">Actions</span></th>}</tr></thead><tbody>{currentCase.items.map((item, index) => <tr key={item.id}>
      <td data-label="Product"><div className="line-product"><span className="line-number">{index + 1}</span>{!locked && <input type="checkbox" aria-label={`Select line ${index + 1}`} checked={selected.includes(item.id)} onChange={event => setSelected(previous => event.target.checked ? [...previous, item.id] : previous.filter(id => id !== item.id))} />}<button disabled={locked} className="line-name" title={isVehicleItem(item) ? item.modelName : item.description} onClick={() => setDraft(isVehicleItem(item) ? { ...item, ...splitEngineDetails(item.cc, item.engineType) } : { ...item })}>{isVehicleItem(item) ? item.modelName || 'Unnamed vehicle draft' : item.description || 'Unnamed spare draft'}</button></div>
      <div className="line-draft-meta"><span className="status-badge">{item.isVerified === false || item.missingFields?.length ? 'Draft - needs review' : 'Details complete'}</span>{!locked ? <LineInput value={item.hsCode || ''} label={`HS line ${index + 1}`} onSave={value => patchLine(item, { hsCode: value })} /> : <span>HS {item.hsCode}</span>}{!locked ? <LineInput value={item.hsnCode} label={`HSN line ${index + 1}`} onSave={value => patchLine(item, { hsnCode: value })} /> : <span>HSN {item.hsnCode}</span>}</div>{isVehicleItem(item) && <div className="vehicle-entry">
        {locked ? <span>{[item.chassisNo, item.engineNo, item.colour].filter(Boolean).join(' / ')}</span> : <>
        <LineInput value={item.chassisNo} label={`Chassis line ${index + 1}`} onSave={value => patchLine(item, { chassisNo: value.toUpperCase() })} />
        <LineInput value={item.engineNo} label={`Engine number line ${index + 1}`} onSave={value => patchLine(item, { engineNo: value.toUpperCase() })} />
        <select className="line-input" aria-label={`Colour line ${index + 1}`} value={item.colour} onChange={event => changeColour(item, event.target.value)}><option value="">Select colour</option>{coloursFor(item).map(c => <option key={c} value={c}>{c}</option>)}<option value="__new__">+ New colour</option></select>
        </>}
      </div>}</td>
      <td data-label="Quantity">{locked ? item.units : <LineInput numeric min={1} value={item.units} label={`Quantity line ${index + 1}`} onSave={value => patchLine(item, { units: Number(value) })} />}{!isVehicleItem(item) && <label className="line-subfield"><span>Boxes</span>{locked ? item.boxCount : <LineInput numeric value={item.boxCount} label={`Boxes line ${index + 1}`} onSave={value => patchLine(item, { boxCount: Number(value) })} />}</label>}</td>
      <td data-label="Weight per unit (kg)"><div className="weight-entry">{(['netWeight', 'grossWeight'] as const).map(key => locked ? <span key={key}>{formatWeight(item[key])}</span> : <LineInput key={key} numeric value={item.missingFields?.includes(key) ? '' : item[key]} label={`${key === 'netWeight' ? 'Net' : 'Gross'} weight line ${index + 1}`} onSave={value => patchLine(item, { [key]: Number(value) })} />)}</div></td>
      {(['unitRate', 'freight'] as const).map(key => <td key={key} data-label={key === 'unitRate' ? 'Unit rate' : 'Freight'}>{locked ? money(item[key]) : <LineInput numeric value={item.missingFields?.includes(key) ? '' : item[key]} label={`${key === 'unitRate' ? 'Rate' : 'Freight'} line ${index + 1}`} onSave={value => patchLine(item, { [key]: Number(value) })} />}</td>)}
      <td data-label="Amount" className="tabular-nums font-semibold"><span className="line-amount">{money(calculateItemAmounts(item).amount)}</span></td>{!locked && <td className="line-actions-cell"><div className="row-actions"><button title="Edit all details" aria-label={`Edit line ${item.id}`} onClick={() => setDraft(isVehicleItem(item) ? { ...item, ...splitEngineDetails(item.cc, item.engineType) } : { ...item })}><Pencil size={16} /></button><button title="Remove line" aria-label={`Remove line ${item.id}`} onClick={() => { if (confirm('Remove this item from the invoice?')) onUpdateItems(currentCase.items.filter(c => c.id !== item.id)); }}><Trash2 size={16} /></button></div></td>}</tr>)}</tbody></table></div>
      {!currentCase.items.length && <div className="empty-state"><Package size={30} /><h3>No line items yet</h3><p>Choose a saved item above to start the invoice.</p><button className="secondary-button" onClick={onNavigateToCatalog}>Manage saved items</button></div>}
    </div>
    {!locked && draft && <div className="modal-backdrop"><form className="modal-card" role="dialog" aria-modal="true" aria-labelledby="line-item-title" onSubmit={e => { e.preventDefault();  if (isVehicleItem(draft) && draft.colour.trim()) onSaveColour(draft, draft.colour.trim()); onUpdateItems(currentCase.items.map(item => item.id === draft.id ? { ...draft, ...(isVehicleItem(draft) ? { ...splitEngineDetails(draft.cc, draft.engineType), colour: draft.colour.trim() } : {}), amount: Math.round(draft.units * draft.unitRate * 100) / 100, isVerified: draft.isVerified !== false && !draftErrors.length } : item)); setDraft(null); }}>
      <div className="section-heading"><h2 id="line-item-title">Edit invoice item</h2><button className="icon-button" type="button" aria-label="Close" onClick={() => setDraft(null)}><X size={20} /></button></div><div className="form-grid">
        {isVehicleItem(draft) ? <>
          <FormField label="Model" value={draft.modelName} onChange={modelName => setDraft({ ...draft, modelName })} /><FormField label="Make" value={draft.make} onChange={make => setDraft({ ...draft, make })} />
          <FormField label="Chassis number" value={draft.chassisNo} onChange={chassisNo => draftField('chassisNo', chassisNo.toUpperCase())} /><FormField label="Engine number" value={draft.engineNo} onChange={engineNo => draftField('engineNo', engineNo.toUpperCase())} />
          <FormField label="Manufacturing month / year" value={draft.manufacturingMonthYear} onChange={manufacturingMonthYear => setDraft({ ...draft, manufacturingMonthYear })} /><FormField label="Vehicle registration month / year" value={draft.registrationMonthYear || ''} onChange={registrationMonthYear => setDraft({ ...draft, registrationMonthYear })} /><InvoiceColourField value={draft.colour} options={coloursFor(draft)} onChange={colour => draftField('colour', colour)} /><FormField label="CC" value={draft.cc} onChange={cc => setDraft({ ...draft, cc })} /><label className="field"><span>Engine type</span><select aria-label="Engine type" value={normalizeEngineType(draft.engineType || '')} onChange={e => setDraft({ ...draft, engineType: e.target.value })}><option value="">Select fuel</option><option value="PETROL ENGINE">Petrol</option><option value="DIESEL ENGINE">Diesel</option></select></label><FormField label="Temporary registration mark (NOC only)" value={draft.tempRegNo || ''} onChange={tempRegNo => setDraft({ ...draft, tempRegNo })} />
        </> : <><FormField label="Description" required value={draft.description} onChange={description => setDraft({ ...draft, description })} /><FormField label="Box count" type="number" min={0} value={draft.boxCount} onChange={value => setDraft({ ...draft, boxCount: Number(value) })} /><FormField label="Package dimensions" value={draft.packageDimensions || ''} onChange={packageDimensions => setDraft({ ...draft, packageDimensions })} /></>}
        <FormField label="HS code" hint="Shown on proforma and final export documents." value={draft.hsCode || ''} onChange={hsCode => draftField('hsCode', hsCode)} /><FormField label="HSN code" hint="Indian code, shown on customs documents." value={draft.hsnCode} onChange={hsnCode => draftField('hsnCode', hsnCode)} />
        {([['units', 'Quantity'], ['unitRate', `Unit rate (${currentCase.currency})`], ['freight', `Total freight (${currentCase.currency})`], ['netWeight', `Net weight per ${isVehicleItem(draft) ? 'vehicle' : 'piece'} (kg)`], ['grossWeight', `Gross weight per ${isVehicleItem(draft) ? 'vehicle' : 'piece'} (kg)`]] as const).map(([key, label]) => <FormField key={key} label={label} type="number" min={key === 'units' ? 1 : 0} value={draft.missingFields?.includes(key) ? '' : draft[key]} onChange={value => draftField(key, Number(value), value === '')} />)}
      </div>{isVehicleItem(draft) && <label className="checkbox-field verify-identity"><input type="checkbox" checked={draft.isVerified !== false} disabled={!draft.chassisNo.trim() || Boolean(validateEngineNumber(draft.engineNo))} onChange={event => setDraft({ ...draft, isVerified: event.target.checked })} /><span>I checked chassis and engine numbers against the RC.</span></label>}{vin && vin.warnings.length > 0 && <div className="info-panel">{vin.warnings.join(' ')}</div>}{draftErrors.length > 0 && <div className="info-panel" role="alert">{draftErrors.join(' ')}</div>}<p className="muted">Amount is calculated as (quantity × unit rate) + freight. Freight is a line total. Weights are per unit and multiplied by quantity.</p><div className="form-actions"><button type="button" className="secondary-button" onClick={() => setDraft(null)}>Cancel</button><button type="submit" className="primary-button" >{draftErrors.length || draft.missingFields?.length ? 'Save draft' : 'Save line item'}</button></div>
    </form></div>}
  </div>;
}
