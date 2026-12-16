import { useRef, useState } from 'react';
import { catalogColours, uniqueColours } from '../utils/catalogItems';
import { normalizeEngineType } from '../utils/engineValidation';
import { Plus, X } from 'lucide-react';
import { CatalogItem, ItemType } from '../types/exportTypes';
import { splitEngineDetails } from '../utils/engineDetails';
import { FormField } from './FormField';
import { MonthYearField } from './MonthYearField';
import { displayMonthYear, normalizeMonthYear } from '../utils/monthYear';

export const EMPTY_CATALOG_ITEM: CatalogItem = { id: '', name: '', make: '', itemType: 'motorcycle', hsCode: '', hsnCode: '', cc: '', engineType: '', defaultColour: '', defaultMfgYear: '', defaultNetWeight: 0, defaultGrossWeight: 0, defaultRate: 0, defaultFreight: 0 };

export function CatalogItemModal({ draft, title, submitLabel = 'Save item', onChange, onClose, onSave }: {
  draft: CatalogItem;
  title: string;
  submitLabel?: string;
  onChange: (item: CatalogItem) => void;
  onClose: () => void;
  onSave: (item: CatalogItem) => void;
}) {
  const [newColour, setNewColour] = useState('');
  const originalDate = useRef(draft.defaultMfgYear);
  const colours = catalogColours(draft);
  const invalidDate = draft.itemType !== 'spare' && normalizeMonthYear(draft.defaultMfgYear) === undefined
    && (!draft.id || draft.defaultMfgYear !== originalDate.current);
  function addColour() {
    if (!newColour.trim()) return;
    onChange({ ...draft, defaultColour: '', colours: uniqueColours([...colours, newColour]) });
    setNewColour('');
  }
  return <div className="modal-backdrop"><form className="modal-card" role="dialog" aria-modal="true" aria-labelledby="catalog-item-title" onSubmit={event => {
    event.preventDefault();
    if (invalidDate || !draft.name.trim() || (draft.itemType !== 'spare' && !draft.make.trim())) return;
    onSave({ ...draft, ...(draft.itemType !== 'spare' ? splitEngineDetails(draft.cc, draft.engineType) : {}), defaultMfgYear: displayMonthYear(draft.defaultMfgYear), colours: draft.itemType === 'spare' ? [] : uniqueColours([...colours, newColour]), defaultColour: '', id: draft.id || crypto.randomUUID(), name: draft.name.trim(), make: draft.make.trim(), hsCode: (draft.hsCode || '').trim(), hsnCode: draft.hsnCode.trim() });
  }}>
    <div className="section-heading"><h2 id="catalog-item-title">{title}</h2><button type="button" aria-label="Close" className="icon-button" onClick={onClose}><X size={20} /></button></div>
    <div className="form-grid"><label className="field"><span>Item type</span><select aria-label="Item type" value={draft.itemType} onChange={event => onChange({ ...draft, itemType: event.target.value as ItemType })}>{(['motorcycle', 'scooter', 'car', 'commercial', 'tractor', 'spare', 'other'] as const).map(type => <option key={type} value={type}>{type === 'commercial' ? 'Commercial vehicle' : type === 'spare' ? 'Spare part' : type[0].toUpperCase() + type.slice(1)}</option>)}</select></label><FormField label="Item / model name" required value={draft.name} onChange={name => onChange({ ...draft, name })} />{draft.itemType !== 'spare' && <FormField label="Make / manufacturer" required value={draft.make} onChange={make => onChange({ ...draft, make })} />}<FormField label="HS code" hint="Shown on proforma and final export documents." value={draft.hsCode || ''} onChange={hsCode => onChange({ ...draft, hsCode })} /><FormField label="HSN code" hint="Indian code, shown on customs documents." value={draft.hsnCode} onChange={hsnCode => onChange({ ...draft, hsnCode })} />
      {draft.itemType !== 'spare' ? <><FormField label="CC" value={draft.cc || ''} onChange={cc => onChange({ ...draft, cc })} /><label className="field"><span>Engine type</span><select aria-label="Engine type" value={normalizeEngineType(draft.engineType || '')} onChange={e => onChange({ ...draft, engineType: e.target.value })}><option value="">Select fuel</option><option value="PETROL ENGINE">Petrol</option><option value="DIESEL ENGINE">Diesel</option></select></label><MonthYearField label="Manufacturing month / year" value={draft.defaultMfgYear || ''} onChange={defaultMfgYear => onChange({ ...draft, defaultMfgYear })} /></> : <p className="muted">Quantity and boxes are entered separately for each invoice line.</p>}
      {([['defaultNetWeight', `Net weight per ${draft.itemType === 'spare' ? 'piece' : 'vehicle'} (kg)`], ['defaultGrossWeight', `Gross weight per ${draft.itemType === 'spare' ? 'piece' : 'vehicle'} (kg)`], ['defaultRate', 'Default unit rate'], ['defaultFreight', 'Default freight']] as const).map(([key, label]) => <FormField key={key} label={label} required type="number" min={0} value={draft[key]} onChange={value => onChange({
        ...draft, [key]: Number(value),
        ...(draft.itemType !== 'spare' && (key === 'defaultNetWeight' || key === 'defaultGrossWeight')
          ? { defaultNetWeight: Number(value), defaultGrossWeight: Number(value) } : {}),
      })} />)}
    </div>
    {draft.itemType !== 'spare' && <fieldset className="catalog-colours">
      <legend>Available colours</legend>
      {colours.length > 0 && <ul aria-label="Saved colour options">
        {colours.map(colour => <li key={colour}>
          <span>{colour}</span>
          <button type="button" aria-label={`Remove colour ${colour}`} onClick={() => onChange({
            ...draft, defaultColour: '', colours: colours.filter(option => option !== colour),
          })}><X size={14} /></button>
        </li>)}
      </ul>}
      <div className="catalog-colour-entry">
        <input type="text" className="standalone-input" aria-label="New colour" placeholder="Enter a colour" value={newColour}
          onChange={event => setNewColour(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addColour(); } }} />
        <button type="button" className="secondary-button" disabled={!newColour.trim()} onClick={addColour}><Plus size={16} />Add colour</button>
      </div>
    </fieldset>}
    <div className="form-actions"><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button className="primary-button" type="submit" disabled={invalidDate}>{submitLabel}</button></div>
  </form></div>;
}
