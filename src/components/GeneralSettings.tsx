import { CompanyInfoView } from './CompanyInfoView';
import type { SettingsTab } from '../app/useWorkspaceRoute';
import { PageHeader } from './ui/PageHeader';
import { useDirtyForm } from '../hooks/useDirtyForm';
import { useState } from 'react';
import { Save, Check, Download, History, Upload, SlidersHorizontal, Building2, Printer, Shield, Database } from 'lucide-react';
import { AppSettings, CompanyInfo, ExportCase } from '../types/exportTypes';
import { FormField } from './FormField';
import { LetterheadUpload } from './LetterheadUpload';
import { useToast } from './ToastProvider';

const SECTIONS = [
  { id: 'defaults', label: 'Invoice defaults', icon: SlidersHorizontal },
  { id: 'company', label: 'Company Info', icon: Building2 },
  { id: 'printing', label: 'Printing', icon: Printer },
  { id: 'security', label: 'Security', icon: Shield },
  { id: 'backup', label: 'Data & backup', icon: Database },
  { id: 'recent-activity', label: 'Activity', icon: History },
] as const;

export function GeneralSettings({ tab, onTabChange, company, onSaveCompany, settings, onSave, cases, onBackup, onRestore }: {
  tab: SettingsTab; onTabChange: (tab: SettingsTab) => void;
  company: CompanyInfo; onSaveCompany: (company: CompanyInfo) => void;
  settings: AppSettings; onSave: (settings: AppSettings) => void;
  cases: ExportCase[]; onBackup: () => void; onRestore: (file: File) => void;
}) {
  const toast = useToast();
  const [draft, setDraft] = useState({ ...settings });
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  useDirtyForm(dirty);
  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' });
  const [passwordError, setPasswordError] = useState('');
  const activity = cases.flatMap(c => c.auditLog.map(log => ({ ...log, invoice: c.commercialInvoiceNo }))).sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  return <div className="page-content settings-page">
    <PageHeader title="General" />
    <div className="settings-tabs" role="tablist" aria-label="Settings sections" onKeyDown={event => {
      const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
      const current = buttons.indexOf(event.target as HTMLButtonElement);
      if (current < 0) return;
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
        : event.key === 'ArrowRight' ? (current + 1) % buttons.length
        : event.key === 'ArrowLeft' ? (current + buttons.length - 1) % buttons.length : -1;
      if (next < 0) return;
      event.preventDefault();
      buttons[next].focus();
    }}>
      {SECTIONS.map(({ id, label, icon: Icon }) => <button key={id} id={`settings-tab-${id}`} type="button" role="tab"
        aria-selected={tab === id} aria-controls="settings-panel" tabIndex={tab === id ? 0 : -1}
        onClick={() => { if (tab !== id) onTabChange(id); }}>
        <Icon size={17} aria-hidden="true" />{label}
      </button>)}
    </div>
    <div className="settings-panel" id="settings-panel" role="tabpanel" aria-labelledby={`settings-tab-${tab}`}>
    {tab === 'company' && <CompanyInfoView company={company} onSave={onSaveCompany} />}
    {(tab === 'defaults' || tab === 'printing') && <form className="space-y-6" onChange={() => { setSaved(false); setDirty(true); }} onSubmit={e => { e.preventDefault(); onSave(draft); setSaved(true); setDirty(false); toast.success('General settings saved.'); }}>
      {tab === 'defaults' && <>
      <section className="surface form-section"><h2>Application</h2><FormField label="Application name" required value={draft.appName} onChange={appName => setDraft({ ...draft, appName })} /></section>
      <section id="defaults" className="surface form-section"><h2>Invoice defaults</h2><p className="muted">Applied when you create an invoice. You can edit these values within each invoice.</p><div className="form-grid">{([['invoicePrefix', 'Invoice number prefix'], ['currency', 'Currency code'], ['currencySymbol', 'Currency symbol'], ['paymentTerms', 'Payment terms'], ['incoterms', 'Incoterms'], ['portOfLoading', 'Port of loading'], ['portOfDischarge', 'Port of discharge'], ['countryOfOrigin', 'Country of origin']] as const).map(([key, label]) => <FormField key={key} label={label} required value={draft[key] || ''} onChange={value => setDraft({ ...draft, [key]: value })} />)}</div><FormField label="Invoice declaration" multiline value={draft.declaration} onChange={declaration => setDraft({ ...draft, declaration })} /></section>
      </>}
      {tab === 'printing' && <>
      <section id="printing" className="surface form-section"><h2>Document printing</h2><p className="muted">A4 portrait · Times New Roman · 8 mm margins. Invoice text defaults to 7 pt, matching your PowerPoint size. Letters use the body size. The same header and footer appear on every page of every document.</p><div className="form-grid"><FormField label="Body size (pt)" type="number" min={9} max={14} required value={draft.printBodySize} onChange={value => setDraft({ ...draft, printBodySize: Number(value) })} /><FormField label="Invoice font size (pt)" type="number" min={6} max={12} required value={draft.printTableSize} onChange={value => setDraft({ ...draft, printTableSize: Number(value) })} /></div></section>
      <section className="surface form-section"><h2>Header & footer images</h2><p className="muted">PNG, JPEG, or WebP · Maximum 1 MB per image. Images are fitted without cropping or stretching. Save settings after uploading.</p><div className="form-grid"><LetterheadUpload kind="header" value={draft.headerImage} onChange={headerImage => { setSaved(false); setDirty(true); setDraft(prev => ({ ...prev, headerImage })); }} /><LetterheadUpload kind="footer" value={draft.footerImage} onChange={footerImage => { setSaved(false); setDirty(true); setDraft(prev => ({ ...prev, footerImage })); }} /></div></section>
      <section className="surface form-section"><h2>Supporting document templates</h2><p className="muted">The exporter undertaking, NOC, and Beneficiary Certificate use approved fixed templates. Invoice dates, parties, vehicle details, LC references, and shipping information are filled automatically.</p></section>
      </>}
      <div className="form-actions">{saved && <span role="status" className="save-status"><Check size={16} />Settings saved</span>}<button className="primary-button" type="submit"><Save size={16} />Save settings</button></div>
    </form>}
    {tab === 'security' && <section id="security" className="surface form-section mt-6"><h2>Account security</h2><p className="muted">Changing the password signs out every active Xbook session.</p><form className="form-grid mt-4" onSubmit={async event => { event.preventDefault(); setPasswordError(''); if (passwords.next !== passwords.confirm) { setPasswordError('New passwords do not match.'); return; } const response = await fetch('/api/auth/change-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ currentPassword: passwords.current, newPassword: passwords.next }) }); const body = await response.json(); if (!response.ok) { setPasswordError(body.error || 'Password could not be changed.'); return; } window.location.reload(); }}><FormField label="Current password" type="password" required value={passwords.current} onChange={current => setPasswords({ ...passwords, current })} /><FormField label="New password" type="password" required value={passwords.next} onChange={next => setPasswords({ ...passwords, next })} /><FormField label="Confirm new password" type="password" required value={passwords.confirm} onChange={confirm => setPasswords({ ...passwords, confirm })} />{passwordError && <p role="alert" className="text-red-600 text-xs">{passwordError}</p>}<div className="form-actions"><button type="submit" className="secondary-button">Change password</button></div></form></section>}
    {tab === 'backup' && <section id="backup" className="surface form-section mt-6"><div className="section-heading"><div><h2>Data & backup</h2><p className="muted">Your invoices and settings are saved to your account. Keep periodic JSON backups in a safe location.</p></div><div className="flex gap-2 flex-wrap"><label className="secondary-button cursor-pointer"><Upload size={16} />Restore backup<input className="sr-only" type="file" accept="application/json,.json" aria-label="Restore JSON backup" onChange={event => { const file = event.target.files?.[0]; if (file) onRestore(file); event.target.value = ''; }} /></label><button className="secondary-button" onClick={onBackup}><Download size={16} />Download backup</button></div></div></section>}
    {tab === 'recent-activity' && <section id="recent-activity" className="surface form-section mt-6"><div className="section-heading"><h2 className="flex items-center gap-2"><History size={18} />Recent activity</h2><span className="muted">Latest 50 events</span></div><div className="activity-list">{activity.slice(0, 50).map(entry => <div key={`${entry.invoice}-${entry.id}`}><span className="activity-dot" /><div><strong>{entry.action}</strong><p>{entry.invoice} · {entry.details}</p></div><time>{entry.timestamp}</time></div>)}{!activity.length && <p className="muted">Your invoice activity will appear here.</p>}</div></section>}
    </div>
  </div>;
}
