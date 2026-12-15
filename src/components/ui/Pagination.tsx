import { ChevronLeft, ChevronRight } from 'lucide-react';

export function Pagination({ page, pages, total, size, setPage }: {
  page: number; pages: number; total: number; size: number; setPage: (page: number) => void;
}) {
  if (!total) return null;
  if (pages === 1) return <div className="pagination"><span role="status">{total} {total === 1 ? 'result' : 'results'}</span></div>;
  return <nav className="pagination" aria-label="Table pagination">
    <span role="status">{(page - 1) * size + 1}{'–'}{Math.min(page * size, total)} of {total}</span>
    <div>
      <button type="button" className="secondary-button" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={16} /></button>
      <span>Page {page} of {pages}</span>
      <button type="button" className="secondary-button" aria-label="Next page" disabled={page >= pages} onClick={() => setPage(page + 1)}><ChevronRight size={16} /></button>
    </div>
  </nav>;
}
