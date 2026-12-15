import { useEffect } from 'react';

export function DialogLifecycle() {
  useEffect(() => {
    let active: HTMLElement | null = null;
    let returnTo: HTMLElement | null = null;
    const focusable = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href], [tabindex]')].filter(el => !el.hasAttribute('disabled') && el.tabIndex >= 0 && el.getClientRects().length);
    const update = () => {
      const dialogs = [...document.querySelectorAll<HTMLElement>('[role="dialog"], .modal-backdrop > .modal-card')];
      const next = dialogs.at(-1) || null;
      if (next === active) return;
      if (!next) { const target = returnTo; active = null; returnTo = null; if (target?.isConnected) target.focus(); return; }
      if (!active) returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      active = next;
      next.setAttribute('role', 'dialog'); next.setAttribute('aria-modal', 'true');
      if (!next.hasAttribute('aria-labelledby') && !next.hasAttribute('aria-label')) next.setAttribute('aria-label', next.querySelector('h2')?.textContent || 'Dialog');
      if (!next.contains(document.activeElement)) (next.querySelector<HTMLElement>('[data-dialog-initial-focus]') || focusable(next)[0] || next).focus();
    };
    const keydown = (event: KeyboardEvent) => {
      if (!active) return;
      if (event.key === 'Escape') {
        const close = active.querySelector<HTMLButtonElement>('button[aria-label^="Close"], button[aria-label^="Cancel"]');
        if (close) { event.preventDefault(); close.click(); }
      }
      if (event.key === 'Tab') {
        const controls = focusable(active); const first = controls[0], last = controls.at(-1);
        if (!first) { event.preventDefault(); return; }
        if (event.shiftKey && (document.activeElement === first || !active.contains(document.activeElement))) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && (document.activeElement === last || !active.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
      }
    };
    const observer = new MutationObserver(update); observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener('keydown', keydown); update();
    return () => { observer.disconnect(); document.removeEventListener('keydown', keydown); };
  }, []);
  return null;
}
