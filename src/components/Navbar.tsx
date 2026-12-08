import { CloudSaveStatus } from './CloudSaveStatus';
import { InstallApp } from './InstallApp';
import { LogOut, Menu } from 'lucide-react';
import { AppView } from '../types/exportTypes';
import { NAV_ITEMS } from './Sidebar';
import { useAuth } from './AuthGate';

export function Navbar({ activeView, onToggleSidebar }: { activeView: AppView; onToggleSidebar: () => void }) {
  const auth = useAuth();
  return <header className="topbar no-print"><button className="mobile-menu" onClick={onToggleSidebar} aria-label="Toggle navigation"><Menu size={20} /></button><span>Workspace</span><span className="text-slate-300">/</span><strong>{NAV_ITEMS.find(item => item.id === activeView)?.label}</strong><CloudSaveStatus /><InstallApp /><div className="topbar-account"><span>{auth.username}</span><button className="secondary-button" onClick={() => void auth.logout()}><LogOut size={15} />Sign out</button></div></header>;
}
