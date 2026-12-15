import { useEffect, useState } from 'react';

export function useQueryValue(key: string, fallback: string, resetPage?: string) {
  const read = () => new URLSearchParams(location.search).get(key) ?? fallback;
  const [value, setValue] = useState(read);
  useEffect(() => {
    const sync = () => setValue(read());
    window.addEventListener('popstate', sync);
    window.addEventListener('xbook:viewchange', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('xbook:viewchange', sync);
    };
  }, [key, fallback]);

  function update(next: string) {
    const url = new URL(location.href);
    if (next === fallback) url.searchParams.delete(key);
    else url.searchParams.set(key, next);
    if (resetPage) url.searchParams.delete(resetPage);
    history.replaceState(history.state, '', url);
    if (resetPage) window.dispatchEvent(new Event('xbook:viewchange'));
    setValue(next);
  }
  return [value, update] as const;
}
