import { useEffect, useRef, useState } from 'react';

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
  const [value, setValue] = useState<T>(() => { const saved = readSaved(key, initial); return normalize ? normalize(saved) : saved; });
  const [error, setError] = useState('');
  const [hydrated, setHydrated] = useState(false);
  const revision = useRef(0);
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const response = await fetch(`/api/state/${encodeURIComponent(key)}`);
        if (response.ok) { const body = await response.json(); revision.current = Number(body.revision) || 0; const saved = body.value as T; if (active) setValue(normalize ? normalize(saved) : saved); }
        else if (response.status === 404) {
          const migration = await fetch(`/api/state/${encodeURIComponent(key)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value, revision: 0 }) });
          if (!migration.ok) throw new Error('Database migration failed.');
          revision.current = Number((await migration.json()).revision) || 1;
        }
        else throw new Error('Database read failed.');
        localStorage.removeItem(key);
        if (active) { setHydrated(true); setError(''); }
      } catch { if (active) { setHydrated(true); setError('Could not load this data from the database. Check that the application server is running.'); } }
    })();
    return () => { active = false; };
  }, [key]);
  useEffect(() => {
    if (!hydrated) return;
    const timeout = window.setTimeout(() => { void fetch(`/api/state/${encodeURIComponent(key)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value, revision: revision.current }) }).then(async response => { if (response.status === 409) throw new Error('This data changed in another tab. Reload before making more changes.'); if (!response.ok) throw new Error('Changes could not be saved to the database.'); revision.current = Number((await response.json()).revision) || revision.current; setError(''); }).catch((reason: Error) => setError(`${reason.message} Download a backup from General before closing the app.`)); }, 200);
    return () => window.clearTimeout(timeout);
  }, [key, value]);
  return [value, setValue, error, !hydrated] as const;
}

export function localDate() {
  return new Date().toLocaleDateString('en-GB').replace(/\//g, '-');
}
