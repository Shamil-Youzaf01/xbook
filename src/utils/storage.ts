import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';

export const syncStates = new Map<string, { phase: string; time?: string }>();
const syncListeners = new Set<() => void>();
const retrySaves = new Map<string, () => void>();
export const subscribeSync = (listener: () => void) => { syncListeners.add(listener); return () => { syncListeners.delete(listener); }; };
export const syncSnapshot = () => JSON.stringify([...syncStates.values()]);
export const retryCloudSaves = () => retrySaves.forEach(retry => retry());
function reportSync(key: string, phase: string) { syncStates.set(key, { phase, time: phase === 'saved' ? new Date().toISOString() : undefined }); syncListeners.forEach(listener => listener()); }
const dirtyEditors = new Set<string>();
export function reportEditorDirty(key: string, dirty: boolean) {
  if (dirty) { dirtyEditors.add(key); reportSync(`editor:${key}`, 'editing'); }
  else { dirtyEditors.delete(key); syncStates.delete(`editor:${key}`); syncListeners.forEach(listener => listener()); }
}
export function confirmNavigation() { return !dirtyEditors.size || window.confirm('This form has unsaved changes. Leave without saving those edits?'); }

export function readSaved<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    if (value !== null) return JSON.parse(value) as T;
  } catch (error) {
    console.error(`Unable to load ${key}`, error);
  }
  return fallback;
}

export function useSavedState<T>(key: string, initial: T, normalize?: (value: T) => T) {
  const [value, setInternal] = useState<T>(() => { const saved = readSaved(key, initial); return normalize ? normalize(saved) : saved; });
  const [error, setError] = useState('');
  const [hydrated, setHydrated] = useState(false);
  const revision = useRef(0);
  const ready = useRef(false), active = useRef(true), inFlight = useRef(false), conflict = useRef(false);
  const version = useRef(0), savedVersion = useRef(0), latest = useRef(value);
  latest.current = value;
  const flushRef = useRef<() => void>(() => {});
  const setValue: Dispatch<SetStateAction<T>> = useCallback(update => {
    if (!ready.current) { setError('Data has not loaded. Retry the connection before making changes.'); return; }
    const next = typeof update === 'function' ? (update as (value: T) => T)(latest.current) : update;
    if (Object.is(next, latest.current)) return;
    latest.current = next;
    version.current++;
    reportSync(key, conflict.current ? 'conflict' : 'pending');
    setInternal(next);
  }, [key]);

  const flush = useCallback(async () => {
    if (!ready.current || inFlight.current || conflict.current || version.current === savedVersion.current) return;
    inFlight.current = true;
    const sendingVersion = version.current, sendingValue = latest.current;
    reportSync(key, 'saving');
    let succeeded = false;
    try {
      const response = await fetch(`/api/state/${encodeURIComponent(key)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value: sendingValue, revision: revision.current }) });
      if (response.status === 401) throw new Error('Your session expired. Sign in to Xbook in another tab, then retry here to save your changes.');
      if (response.status === 409) { conflict.current = true; throw new Error('Another device changed this data. Download a backup of your pending work before reloading.'); }
      if (!response.ok) throw new Error('Changes have not reached the cloud. Keep this tab open and retry.');
      revision.current = Number((await response.json()).revision);
      savedVersion.current = sendingVersion; succeeded = true;
      if (active.current) { setError(''); reportSync(key, version.current === sendingVersion ? 'saved' : 'pending'); }
    } catch (reason) {
      if (active.current) { setError(reason instanceof Error ? reason.message : 'Connection lost. Keep this tab open and retry.'); reportSync(key, conflict.current ? 'conflict' : 'error'); }
    } finally {
      inFlight.current = false;
      if (succeeded && active.current && version.current > savedVersion.current) queueMicrotask(() => flushRef.current());
    }
  }, [key]);
  flushRef.current = () => { void flush(); };
  useEffect(() => {
    active.current = true;
    async function load() {
      try {
        const response = await fetch(`/api/state/${encodeURIComponent(key)}`);
        if (!active.current) return;
        if (response.ok) { const body = await response.json(); revision.current = Number(body.revision) || 0; const saved = body.value as T; if (active.current) setInternal(normalize ? normalize(saved) : saved); }
        else if (response.status === 404) {
          const migration = await fetch(`/api/state/${encodeURIComponent(key)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value, revision: 0 }) });
          if (!migration.ok) throw new Error('Database migration failed.');
          revision.current = Number((await migration.json()).revision) || 1;
        }
        else if (response.status === 401) throw new Error('Your session expired. Sign in to Xbook in another tab, then retry here.');
        else throw new Error('Could not load your cloud data. Retry the connection; editing is disabled until it loads.');
        localStorage.removeItem(key);
        if (active.current) { ready.current = true; setHydrated(true); setError(''); reportSync(key, 'saved'); }
      } catch (error) {
        if (active.current) {
          setHydrated(true);
          setError(error instanceof Error && error.message.startsWith('Your session expired.')
            ? error.message : 'Could not load your cloud data. Retry the connection; editing is disabled until it loads.');
          reportSync(key, 'error');
        }
      }
    }
    void load();
    const retry = () => { if (!ready.current) void load(); else flushRef.current(); };
    retrySaves.set(key, retry);
    const warn = (event: BeforeUnloadEvent) => { if (version.current !== savedVersion.current) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('online', retry); window.addEventListener('beforeunload', warn);
    return () => { active.current = false; retrySaves.delete(key); syncStates.delete(key); window.removeEventListener('online', retry); window.removeEventListener('beforeunload', warn); };
  }, [key]);
  useEffect(() => {
    if (!hydrated) return;
    const timeout = window.setTimeout(() => flushRef.current(), 350);
    return () => window.clearTimeout(timeout);
  }, [key, value]);
  return [value, setValue, error, !hydrated] as const;
}

export function localDate() {
  return new Date().toLocaleDateString('en-GB').replace(/\//g, '-');
}
