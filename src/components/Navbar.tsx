import { confirmNavigation } from '../utils/storage';
import { CloudSaveStatus } from './CloudSaveStatus';
import { ArrowLeft, ChevronDown, LogOut, Menu, UserRound } from 'lucide-react';
import type { AppView } from '../types/exportTypes';
import { NAV_ITEMS } from './Sidebar';
import { useAuth } from './AuthGate';

function registerUrl() {
  const url = new URL(location.href);
  for (const key of ['view', 'invoice', 'tab', 'settingsTab']) url.searchParams.delete(key);
  return url.pathname + url.search;
}

export function Navbar({ activeView, record, navigationOpen, onToggleSidebar, onNavigate }: {
  activeView: AppView; record?: string; navigationOpen: boolean; onToggleSidebar: () => void;
  onNavigate: (view: AppView) => void;
}) {
  const auth = useAuth();
  const label = NAV_ITEMS.find(item => item.id === activeView)?.label;
  return <header className={`topbar no-print${record ? " invoice-topbar" : ""}`}>
    <button className="mobile-menu icon-button" onClick={onToggleSidebar} aria-label="Toggle navigation" aria-expanded={navigationOpen} aria-controls="workspace-navigation"><Menu size={19} /></button>
    <nav className="workspace-breadcrumb" aria-label="Breadcrumb">
      {record ? <a className="invoice-register-link" href={registerUrl()} onClick={event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        onNavigate('invoices');
      }}><ArrowLeft size={16} aria-hidden="true" />Invoices</a> : <span aria-current="page">{label}</span>}
    </nav>
    <CloudSaveStatus />
    <details className="workspace-profile" onKeyDown={event => {
      if (event.key === 'Escape') { event.currentTarget.open = false; event.currentTarget.querySelector('summary')?.focus(); }
    }}>
      <summary aria-label="Account options"><UserRound size={17} /><ChevronDown size={13} /></summary>
      <div className="workspace-profile-menu">
        <strong>{auth.username}</strong>
        <button onClick={event => { event.currentTarget.closest('details')!.open = false; onNavigate('general'); }}>Settings</button>
        <button onClick={() => { if (confirmNavigation()) void auth.logout(); }}><LogOut size={15} />Sign out</button>
      </div>
    </details>
  </header>;
}
