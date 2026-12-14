import { normalizeEngineType } from '../utils/engineValidation';
import { X } from 'lucide-react';
import { CatalogItem, ItemType } from '../types/exportTypes';
import { splitEngineDetails } from '../utils/engineDetails';
import { FormField } from './FormField';

export const EMPTY_CATALOG_ITEM: CatalogItem = { id: '', name: '', make: '', itemType: 'motorcycle', hsCode: '', hsnCode: '', cc: '', engineType: '', defaultColour: '', defaultMfgYear: '', defaultNetWeight: 0, defaultGrossWeight: 0, defaultRate: 0, defaultFreight: 0 };

export function CatalogItemModal({ draft, title, submitLabel = 'Save item', onChange, onClose, onSave }: {
  draft: CatalogItem;
  title: string;
  submitLabel?: string;
  onChange: (item: CatalogItem) => void;
  onClose: () => void;
  onSave: (item: CatalogItem) => void;
}) {
  return <div className="modal-backdrop"><form className="modal-card" role="dialog" aria-modal="true" aria-labelledby="catalog-item-title" onSubmit={event => {
    event.preventDefault();
    if (!draft.name.trim() || (draft.itemType !== 'spare' && !draft.make.trim())) return;
    onSave({ ...draft, ...(draft.itemType !== 'spare' ? splitEngineDetails(draft.cc, draft.engineType) : {}), colours: [...new Set([...(draft.colours || []), draft.defaultColour || ''].map(c => c.trim()).filter(Boolean))], id: draft.id || crypto.randomUUID(), name: draft.name.trim(), make: draft.make.trim(), hsCode: (draft.hsCode || '').trim(), hsnCode: draft.hsnCode.trim() });
  }}>
    <div className="section-heading"><h2 id="catalog-item-title">{title}</h2><button type="button" aria-label="Close" className="icon-button" onClick={onClose}><X size={20} /></button></div>
    <div className="form-grid"><label className="field"><span>Item type</span><select aria-label="Item type" value={draft.itemType} onChange={event => onChange({ ...draft, itemType: event.target.value as ItemType })}>{(['motorcycle', 'scooter', 'car', 'commercial', 'tractor', 'spare', 'other'] as const).map(type => <option key={type} value={type}>{type === 'commercial' ? 'Commercial vehicle' : type === 'spare' ? 'Spare part' : type[0].toUpperCase() + type.slice(1)}</option>)}</select></label><FormField label="Item / model name" required value={draft.name} onChange={name => onChange({ ...draft, name })} />{draft.itemType !== 'spare' && <FormField label="Make / manufacturer" required value={draft.make} onChange={make => onChange({ ...draft, make })} />}<FormField label="HS code" value={draft.hsCode || ''} onChange={hsCode => onChange({ ...draft, hsCode })} /><FormField label="HSN code" value={draft.hsnCode} onChange={hsnCode => onChange({ ...draft, hsnCode })} />
      {draft.itemType !== 'spare' ? <><FormField label="CC" value={draft.cc || ''} onChange={cc => onChange({ ...draft, cc })} /><label className="field"><span>Engine type</span><select aria-label="Engine type" value={normalizeEngineType(draft.engineType || '')} onChange={e => onChange({ ...draft, engineType: e.target.value })}><option value="">Select fuel</option><option value="PETROL ENGINE">Petrol</option><option value="DIESEL ENGINE">Diesel</option></select></label><FormField label="Default colour" value={draft.defaultColour || ''} onChange={defaultColour => onChange({ ...draft, defaultColour })} /><FormField label="Colour variants (one per line)" multiline value={(draft.colours || []).join('\n')} onChange={value => onChange({ ...draft, colours: value.split('\n') })} /><FormField label="Manufacturing month / year" value={draft.defaultMfgYear || ''} onChange={defaultMfgYear => onChange({ ...draft, defaultMfgYear })} /></> : <p className="muted">Quantity and boxes are entered separately for each invoice line.</p>}
      {([['defaultNetWeight', `Net weight per ${draft.itemType === 'spare' ? 'piece' : 'vehicle'} (kg)`], ['defaultGrossWeight', `Gross weight per ${draft.itemType === 'spare' ? 'piece' : 'vehicle'} (kg)`], ['defaultRate', 'Default unit rate'], ['defaultFreight', 'Default freight']] as const).map(([key, label]) => <FormField key={key} label={label} required type="number" min={0} value={draft[key]} onChange={value => onChange({ ...draft, [key]: Number(value) })} />)}
    </div><div className="form-actions"><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button className="primary-button" type="submit">{submitLabel}</button></div>
  </form></div>;
}
