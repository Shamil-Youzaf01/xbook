import { ChevronLeft, ChevronRight } from 'lucide-react';

export function Pagination({ page, pages, total, size, setPage }: {
  page: number; pages: number; total: number; size: number; setPage: (page: number) => void;
}) {
  return <nav className="pagination" aria-label="Table pagination"><span role="status">{total ? `${(page - 1) * size + 1}?${Math.min(page * size, total)} of ${total}` : '0 results'}</span><div><button className="secondary-button" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={16} /></button><span>Page {page} of {pages}</span><button className="secondary-button" aria-label="Next page" disabled={page >= pages} onClick={() => setPage(page + 1)}><ChevronRight size={16} /></button></div></nav>;
}
