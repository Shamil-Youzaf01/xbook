import { PageHeader } from './ui/PageHeader';
import { useDirtyForm } from '../hooks/useDirtyForm';
import { useState } from 'react';
import { Check, Save } from 'lucide-react';
import { CompanyInfo } from '../types/exportTypes';
import { FormField } from './FormField';
import { LetterheadUpload } from './LetterheadUpload';
import { useToast } from './ToastProvider';

export function CompanyInfoView({ company, onSave }: { company: CompanyInfo; onSave: (company: CompanyInfo) => void }) {
  const toast = useToast();
  const [draft, setDraft] = useState(() => structuredClone(company));
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  useDirtyForm(dirty);
  return <div className="page-content"><PageHeader title="Company Info" description="Exporter details, banking and document signatory." />
    <form className="space-y-6" onChange={() => { setSaved(false); setDirty(true); }} onSubmit={e => { e.preventDefault(); onSave(draft); setSaved(true); setDirty(false); toast.success('Company details saved.'); }}>
      <section className="surface form-section"><h2>Company details</h2><p className="muted">Used as the default for new invoices. Existing invoices keep their saved company details.</p><div className="form-grid">
        {([['name', 'Company name'], ['phone', 'Phone'], ['email', 'Email'], ['gst', 'GSTIN'], ['lutNo', 'LUT number'], ['lutDate', 'LUT date']] as const).map(([key, label]) => <FormField key={key} label={label} type={key === 'email' ? 'email' : 'text'} required={key === 'name'} value={draft.exporter[key] || ''} onChange={value => setDraft({ ...draft, exporter: { ...draft.exporter, [key]: value } })} />)}
      </div><FormField label="Registered address" required multiline value={draft.exporter.address} onChange={address => setDraft({ ...draft, exporter: { ...draft.exporter, address } })} /></section>
      <section className="surface form-section"><h2>Bank details</h2><div className="form-grid">{([['acName', 'Account name'], ['accountNumber', 'Account number'], ['bankName', 'Bank name'], ['ifscCode', 'IFSC code'], ['swiftCode', 'SWIFT code'], ['branchAddress', 'Branch address']] as const).map(([key, label]) => <FormField key={key} label={label} multiline={key === 'branchAddress'} value={draft.bankDetails[key]} onChange={value => setDraft({ ...draft, bankDetails: { ...draft.bankDetails, [key]: value } })} />)}</div></section>
      <section className="surface form-section"><h2>Document signatory & seal</h2><p className="muted">The uploaded seal/signature is placed automatically on Proforma and Customs invoices, LUTs, and Beneficiary Certificates. It is not placed on Final invoices or NOCs.</p><div className="form-grid"><FormField label="Signatory name" value={draft.signatory} onChange={signatory => setDraft({ ...draft, signatory })} /><FormField label="Designation" value={draft.signatoryTitle} onChange={signatoryTitle => setDraft({ ...draft, signatoryTitle })} /></div><div className="mt-5"><LetterheadUpload kind="seal" value={draft.sealImage} onChange={sealImage => { setDraft({ ...draft, sealImage }); setSaved(false); setDirty(true); }} /></div></section>
      <div className="form-actions">{saved && <span className="save-status" role="status"><Check size={16} />Company details saved</span>}<button type="submit" className="primary-button"><Save size={16} />Save company details</button></div>
    </form>
  </div>;
}
