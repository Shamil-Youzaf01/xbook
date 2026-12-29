import { useState, type Dispatch, type SetStateAction } from 'react';
import { X, ArrowRight } from 'lucide-react';
import { ExportCase, isVehicleItem } from '../types/exportTypes';
import { applyPackingDetails, createStageSnapshot, type PackingDetails } from '../utils/stageWorkflow';
import { FormField } from './FormField';
import { localDate } from '../utils/storage';

export function StageTransitionModal({ invoice, onClose, onCreate }: { invoice: ExportCase; onClose: () => void; onCreate: (snapshot: ExportCase) => void }) {
  const customs = invoice.stage === 'PROFORMA';
  const [lc, setLc] = useState(invoice.lcDetails || { lcNo: '', lcDate: '', issuingBank: '' });
  const [shipping, setShipping] = useState({ ...invoice.shippingDetails });
  const [date, setDate] = useState(localDate());
  const [confirmed, setConfirmed] = useState(false);
  const [packing, setPacking] = useState<Record<string, PackingDetails>>({});
  const [error, setError] = useState('');
  return <div className="modal-backdrop"><form className="modal-card" role="dialog" aria-modal="true" aria-labelledby="stage-title" onSubmit={e => { e.preventDefault(); if (!confirmed) return; try { if (!invoice.items.length) throw new Error('Add invoice items before creating the next document set.'); onCreate(createStageSnapshot(invoice, { commercialInvoiceDate: date, lcDetails: { lcNo: lc.lcNo.trim(), lcDate: lc.lcDate.trim(), issuingBank: lc.issuingBank?.trim() || '' }, shippingDetails: shipping }, packing)); } catch (e) { setError(e instanceof Error ? e.message : 'Could not create document set.'); } }}>
    <div className="section-heading"><h2 id="stage-title">Create {customs ? 'customs' : 'final'} documents</h2><button type="button" className="icon-button" aria-label="Close" onClick={onClose}><X size={20} /></button></div>
    <p className="muted">{customs ? 'Copies the approved proforma into a Commercial Invoice & Packaging List. Vessel, container, and BL details stay blank until final shipping documents.' : 'Copies the customs document into the final Commercial Invoice & Packaging List and generates the NOC and Beneficiary Certificate.'} The earlier document remains saved.</p>
    <div className="form-grid"><FormField label="Invoice date (DD-MM-YYYY)" required value={date} onChange={setDate} /><FormField label="LC number / code" required value={lc.lcNo} onChange={lcNo => setLc({ ...lc, lcNo })} /><FormField label="LC date (DD-MM-YYYY)" required value={lc.lcDate} onChange={lcDate => setLc({ ...lc, lcDate })} /><FormField label="LC issuing bank" value={lc.issuingBank || ''} onChange={issuingBank => setLc({ ...lc, issuingBank })} />
      {!customs && ([['vesselName', 'Vessel name'], ['containerNo', 'Container number'], ['blNo', 'BL number'], ['shippingBillNo', 'Shipping bill number'], ['shippingBillDate', 'Shipping bill date']] as const).map(([key, label]) => <FormField key={key} label={label} required={['vesselName', 'containerNo', 'blNo'].includes(key)} value={shipping[key] || ''} onChange={value => setShipping({ ...shipping, [key]: value })} />)}
    </div>
    <details className="form-section stage-packing">
      <summary>Update packing details</summary>
      {customs && <p className="muted">You can enter packing details after creating the Customs document.</p>}
      <PackingFields items={invoice.items} packing={packing} setPacking={setPacking} />
    </details>
    <label className="checkbox-field"><input type="checkbox" required checked={confirmed} onChange={e => setConfirmed(e.target.checked)} /><span>{customs ? 'The proforma is approved and the LC has been received.' : 'Customs clearance is approved and the goods have been shipped.'}</span></label>
    {error && <p role="alert" className="text-red-600 text-xs">{error}</p>}<div className="form-actions"><button className="secondary-button" type="button" onClick={onClose}>Cancel</button><button className="primary-button" type="submit" disabled={!confirmed}>Create {customs ? 'customs' : 'final'} set<ArrowRight size={16} /></button></div>
  </form></div>;
}


function PackingFields({ items, packing, setPacking }: {
  items: ExportCase['items']; packing: Record<string, PackingDetails>;
  setPacking: Dispatch<SetStateAction<Record<string, PackingDetails>>>;
}) {
  return <>
      <p className="muted">Enter weights per vehicle or piece and the total box count for each line.</p>
      {items.map((item, index) => {
        const vehicle = isVehicleItem(item);
        const edit = packing[item.id];
        const fields = [
          ['netWeight', 'Net weight'],
          ['grossWeight', 'Gross weight'],
          ...(!vehicle ? [['boxCount', 'Boxes']] as const : []),
        ] as const;
        return <fieldset key={item.id}>
          <legend>{index + 1}. {vehicle ? item.modelName : item.description}</legend>
          <div className="form-grid">
            {fields.map(([key, label]) => <FormField key={key} label={`${label} on line ${index + 1}`}
              type="number" min={0}
              value={edit?.[key] ?? (item.missingFields?.includes(key) ? '' : key === 'boxCount' ? (vehicle ? '' : item.boxCount) : item[key])}
              onChange={value => setPacking(previous => {
                const next = { ...previous[item.id] };
                if (value === '') delete next[key];
                else next[key] = Number(value);
                return { ...previous, [item.id]: next };
              })} />)}
          </div>
        </fieldset>;
      })}
  </>;
}

export function CustomsPackingModal({ invoice, onClose, onSave }: {
  invoice: ExportCase; onClose: () => void; onSave: (packing: Record<string, PackingDetails>) => void;
}) {
  const [packing, setPacking] = useState<Record<string, PackingDetails>>({});
  const [error, setError] = useState('');
  return <div className="modal-backdrop"><form className="modal-card" role="dialog" aria-modal="true"
    aria-labelledby="customs-packing-title" onSubmit={event => {
      event.preventDefault();
      try {
        applyPackingDetails(invoice.items, packing);
        onSave(packing);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'Could not save packing details.');
      }
    }}>
    <div className="section-heading">
      <h2 id="customs-packing-title">Edit Customs packing details</h2>
      <button type="button" className="icon-button" aria-label="Close" onClick={onClose}><X size={20} /></button>
    </div>
    <PackingFields items={invoice.items} packing={packing} setPacking={setPacking} />
    {error && <p role="alert" className="field-error">{error}</p>}
    <div className="form-actions">
      <button type="button" className="secondary-button" onClick={onClose}>Cancel</button>
      <button type="submit" className="primary-button">Save packing details</button>
    </div>
  </form></div>;
}
