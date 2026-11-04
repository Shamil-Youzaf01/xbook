import { FileText, Package, Users, Building2, Settings2, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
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
  return <aside className={`sidebar no-print ${collapsed ? 'is-collapsed' : ''}`}>
    <div className="brand"><div className="brand-mark"><img src="/icons/xbook-sidebar-logo-512.png" alt="" /></div>{!collapsed && <div><strong>{appName}</strong><span>Invoicing workspace</span></div>}</div>
    <nav aria-label="Main navigation">{NAV_ITEMS.map(({ id, label, icon: Icon }) => <button key={id} onClick={() => onNavigate(id)} title={label} aria-current={activeView === id ? 'page' : undefined} className={activeView === id ? 'active' : ''}><Icon size={19} />{!collapsed && <span>{label}</span>}</button>)}</nav>
    <button className="sidebar-collapse" onClick={onToggle} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>{collapsed ? <PanelLeftOpen size={18} /> : <><PanelLeftClose size={18} /><span>Collapse sidebar</span></>}</button>
  </aside>;
}
