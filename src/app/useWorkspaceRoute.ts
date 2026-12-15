import { useEffect, useState } from 'react';
import type { AppView } from '../types/exportTypes';
import { confirmNavigation } from '../utils/storage';

export type InvoiceTab = 'items' | 'details' | 'documents';
export const settingsTabs = ['defaults', 'company', 'printing', 'security', 'backup', 'recent-activity'] as const;
export type SettingsTab = typeof settingsTabs[number];
const views = ['invoices', 'items', 'consignees', 'general'];
const tabs = ['items', 'details', 'documents'];

function readRoute() {
  const query = new URLSearchParams(location.search);
  const module = query.get('view');
  const view = module === 'company' ? 'general' : views.includes(module ?? '') ? module as AppView : 'invoices';
  const invoiceId = view === 'invoices' ? query.get('invoice') : null;
  const tab = query.get('tab');
  const section = module === 'company' ? 'company' : query.get('settingsTab') ?? location.hash.slice(1);
  const settingsTab = settingsTabs.find(value => value === section) ?? 'defaults';
  return { view, invoiceId, tab: tabs.includes(tab ?? '') ? tab as InvoiceTab : 'items' as const, settingsTab };
}

export function useWorkspaceRoute() {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const onBack = () => {
      const next = readRoute();
      if (next.view === route.view && next.invoiceId === route.invoiceId && next.tab === route.tab && next.settingsTab === route.settingsTab) return;
      if (confirmNavigation()) setRoute(next);
      else writeRoute(route);
    };
    window.addEventListener('popstate', onBack);
    return () => window.removeEventListener('popstate', onBack);
  }, [route]);

  function go(view: AppView, invoiceId: string | null = null, tab: InvoiceTab = 'items', settingsTab: SettingsTab = 'defaults') {
    const next = { view, invoiceId, tab, settingsTab };
    writeRoute(next);
    setRoute(next);
  }
  return { ...route, go };
}

function writeRoute(route: ReturnType<typeof readRoute>) {
  const url = new URL(location.href);
  const params = {
    view: route.view === 'invoices' ? null : route.view,
    invoice: route.invoiceId,
    tab: route.invoiceId && route.tab !== 'items' ? route.tab : null,
    settingsTab: route.view === 'general' && route.settingsTab !== 'defaults' ? route.settingsTab : null,
  };
  if (settingsTabs.some(section => url.hash === '#' + section)) url.hash = '';
  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  if (url.href !== location.href) history.pushState(null, '', url);
}
