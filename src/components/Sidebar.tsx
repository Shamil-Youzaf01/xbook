import { FileText, Package, Users, Building2, Settings2, X } from 'lucide-react';
import { AppView } from '../types/exportTypes';

export const NAV_ITEMS = [
  { id: 'invoices', label: 'Invoices', icon: FileText },
  { id: 'items', label: 'Items', icon: Package },
  { id: 'consignees', label: 'Consignees', icon: Users },
  { id: 'company', label: 'Company Info', icon: Building2 },
  { id: 'general', label: 'General', icon: Settings2 },
] as const;

export function Sidebar({ activeView, onNavigate, collapsed, onToggle, appName }: {
  activeView: AppView; onNavigate: (view: AppView) => void; collapsed: boolean; onToggle: () => void; appName: string;
}) {
  return <aside id="workspace-navigation" className={`sidebar no-print ${collapsed ? 'is-collapsed' : ''}`}>
    <div className="brand"><div className="brand-mark"><img src="/icons/xbook-sidebar-logo-512.png" alt="" /></div>{!collapsed && <div><strong>{appName}</strong><span>Invoicing workspace</span></div>}</div>
    <nav aria-label="Main navigation">
      {NAV_ITEMS.map(({ id, label, icon: Icon }) => <button key={id} type="button" aria-label={label}
        aria-current={activeView === id ? 'page' : undefined} className={activeView === id ? 'active' : ''}
        onClick={() => onNavigate(id)}><Icon size={18} /><span>{label}</span></button>)}
    </nav>
    <button type="button" className="sidebar-collapse drawer-close" onClick={onToggle} aria-label="Close navigation menu"><X size={18} />Close menu</button>
  </aside>;
}
