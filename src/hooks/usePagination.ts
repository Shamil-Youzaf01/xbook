import { useQueryValue } from '../app/useQueryValue';

export function usePagination<T>(items: T[], key: string, size = 25) {
  const [page, updatePage] = useQueryValue(key, '1');
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(1, Math.floor(Number(page)) || 1), pages);
  return { page: current, pages, setPage: (next: number) => updatePage(String(next)), total: items.length, size,
    rows: items.slice((current - 1) * size, current * size) };
}
