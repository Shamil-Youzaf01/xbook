import { confirmNavigation } from '../utils/storage';
import { CloudSaveStatus } from './CloudSaveStatus';
import { InstallApp } from './InstallApp';
import { ChevronDown, ChevronRight, LogOut, Menu, UserRound } from 'lucide-react';
import type { AppView } from '../types/exportTypes';
import { NAV_ITEMS } from './Sidebar';
import { useAuth } from './AuthGate';

function registerUrl() {
  const url = new URL(location.href);
  for (const key of ['view', 'invoice', 'tab']) url.searchParams.delete(key);
  return url.pathname + url.search;
}

export function Navbar({ activeView, record, navigationOpen, onToggleSidebar, onNavigate }: {
  activeView: AppView; record?: string; navigationOpen: boolean; onToggleSidebar: () => void;
  onNavigate: (view: AppView) => void;
}) {
  const auth = useAuth();
  const label = NAV_ITEMS.find(item => item.id === activeView)?.label;
  return <header className="topbar no-print">
    <button className="mobile-menu icon-button" onClick={onToggleSidebar} aria-label="Toggle navigation" aria-expanded={navigationOpen} aria-controls="workspace-navigation"><Menu size={19} /></button>
    <nav className="workspace-breadcrumb" aria-label="Breadcrumb">
      {record ? <><a href={registerUrl()} onClick={event => { if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) { event.preventDefault(); onNavigate('invoices'); } }}>Invoices</a><ChevronRight size={14} /><span aria-current="page">{record}</span></> : <span aria-current="page">{label}</span>}
    </nav>
    <CloudSaveStatus />
    <InstallApp />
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
