import { useEffect, useState } from 'react';
import type { AppView } from '../types/exportTypes';
import { confirmNavigation } from '../utils/storage';

export type InvoiceTab = 'items' | 'details' | 'documents';
const views = ['invoices', 'items', 'consignees', 'company', 'general'];
const tabs = ['items', 'details', 'documents'];

function readRoute() {
  const query = new URLSearchParams(location.search);
  const module = query.get('view');
  const view = views.includes(module ?? '') ? module as AppView : 'invoices';
  const invoiceId = view === 'invoices' ? query.get('invoice') : null;
  const tab = query.get('tab');
  return { view, invoiceId, tab: tabs.includes(tab ?? '') ? tab as InvoiceTab : 'items' as const };
}

export function useWorkspaceRoute() {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const onBack = () => {
      const next = readRoute();
      if (next.view === route.view && next.invoiceId === route.invoiceId && next.tab === route.tab) return;
      if (confirmNavigation()) setRoute(next);
      else writeRoute(route);
    };
    window.addEventListener('popstate', onBack);
    return () => window.removeEventListener('popstate', onBack);
  }, [route]);

  function go(view: AppView, invoiceId: string | null = null, tab: InvoiceTab = 'items') {
    const next = { view, invoiceId, tab };
    writeRoute(next);
    setRoute(next);
  }
  return { ...route, go };
}

function writeRoute(route: ReturnType<typeof readRoute>) {
  const url = new URL(location.href);
  for (const [key, value] of Object.entries({ view: route.view === 'invoices' ? null : route.view, invoice: route.invoiceId, tab: route.invoiceId && route.tab !== 'items' ? route.tab : null })) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  if (url.href !== location.href) history.pushState(null, '', url);
}
