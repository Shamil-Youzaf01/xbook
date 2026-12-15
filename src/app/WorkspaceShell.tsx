import { Suspense, useEffect, useState, type ReactNode } from 'react';
import type { AppView } from '../types/exportTypes';
import { Navbar } from '../components/Navbar';
import { Sidebar } from '../components/Sidebar';
import { DialogLifecycle } from '../components/ui/DialogLifecycle';
import { LoadingState } from '../components/ui/LoadingState';
import { WorkspaceErrorBoundary } from './WorkspaceErrorBoundary';
export function WorkspaceShell({ view, record, appName, onNavigate, children, overlays }: {
  view: AppView; record?: string; appName: string; onNavigate: (view: AppView) => void;
  children: ReactNode; overlays: ReactNode;
}) {
  const [compact, setCompact] = useState(() => matchMedia('(max-width: 767px)').matches);
  const [drawer, setDrawer] = useState(false);
  useEffect(() => {
    const media = matchMedia('(max-width: 767px)');
    const sync = () => { setCompact(media.matches); setDrawer(false); };
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && drawer) {
        setDrawer(false);
        requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.mobile-menu')?.focus());
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawer]);
  useEffect(() => {
    if (drawer) document.querySelector<HTMLButtonElement>('#workspace-navigation [aria-current="page"], #workspace-navigation nav button')?.focus();
  }, [drawer]);
  function toggle() {
    setDrawer(open => !open);
  }
  function navigate(next: AppView) {
    onNavigate(next);
    setDrawer(false);
  }
  return <div className="app-shell">
    <a className="skip-link no-print" href="#main-content">Skip to content</a>
    <DialogLifecycle />
    {drawer && <button type="button" className="mobile-nav-backdrop no-print" aria-label="Close navigation" onClick={() => setDrawer(false)} />}
    <Sidebar activeView={view} onNavigate={navigate} collapsed={compact && !drawer} onToggle={toggle} appName={appName} />
    <div className="app-main" inert={compact && drawer}>
      <Navbar activeView={view} record={record} navigationOpen={drawer} onToggleSidebar={toggle} onNavigate={navigate} />
      <main id="main-content" tabIndex={-1} className="app-viewport">
        <WorkspaceErrorBoundary key={view} resetKey={record}>
          <Suspense fallback={<LoadingState />}>{children}</Suspense>
        </WorkspaceErrorBoundary>
      </main>
    </div>
    {overlays}
  </div>;
}
