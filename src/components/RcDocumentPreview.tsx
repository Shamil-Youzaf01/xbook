import { useEffect, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { openPdf } from '../utils/pdfDocument';

export function RcDocumentPreview({ file, requestedPage }: { file: File | null; requestedPage?: number }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [picture, setPicture] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const isPdf = Boolean(file && (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)));
  useEffect(() => { if (pdf && requestedPage) setPage(Math.min(pdf.numPages, Math.max(1, requestedPage))); }, [requestedPage, pdf]);

  useEffect(() => {
    let disposed = false;
    let task: Awaited<ReturnType<typeof openPdf>> | undefined;
    let imageUrl = '';
    setPdf(null); setPage(1); setZoom(100); setPicture(''); setError('');
    setLoading(Boolean(file));
    if (file) void (async () => {
      try {
        if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
          task = await openPdf(file);
          if (disposed) { await task.destroy(); return; }
          const document = await task.promise;
          if (!disposed) setPdf(document);
        } else {
          imageUrl = URL.createObjectURL(file);
          if (!disposed) { setPicture(imageUrl); setLoading(false); }
        }
      } catch {
        if (!disposed) { setError('Cannot preview this document. Try an unprotected PDF or a clear PNG/JPEG image.'); setLoading(false); }
      }
    })();
    return () => { disposed = true; if (task) void task.destroy(); if (imageUrl) URL.revokeObjectURL(imageUrl); };
  }, [file]);

  useEffect(() => {
    if (!pdf) return;
    let disposed = false;
    let renderTask: ReturnType<Awaited<ReturnType<PDFDocumentProxy['getPage']>>['render']> | undefined;
    setPicture(''); setLoading(true); setError('');
    void (async () => {
      try {
        const documentPage = await pdf.getPage(page);
        if (disposed) return;
        const original = documentPage.getViewport({ scale: 1 });
        const viewport = documentPage.getViewport({ scale: Math.min(2.5, 2600 / Math.max(original.width, original.height)) });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
        renderTask = documentPage.render({ canvas, viewport });
        await renderTask.promise;
        if (!disposed) { setPicture(canvas.toDataURL('image/png')); setLoading(false); }
        canvas.width = 0; canvas.height = 0;
      } catch {
        if (!disposed) { setError('This page could not be displayed. Try another page or upload a fresh copy.'); setLoading(false); }
      }
    })();
    return () => { disposed = true; renderTask?.cancel(); };
  }, [pdf, page]);

  return <section aria-label="Source document viewer" className="flex flex-col min-h-0 flex-1">
    {file && <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-300 rounded-t-lg p-2 text-xs">
      <div className="flex items-center gap-2">
        <button type="button" className="secondary-button" aria-label="Previous PDF page" disabled={!pdf || page === 1} onClick={() => setPage(value => value - 1)}>Previous</button>
        <span aria-live="polite">{isPdf ? pdf ? `Page ${page} of ${pdf.numPages}` : 'Loading PDF…' : 'Image'}</span>
        <button type="button" className="secondary-button" aria-label="Next PDF page" disabled={!pdf || page === pdf.numPages} onClick={() => setPage(value => value + 1)}>Next</button>
      </div>
      <div className="flex items-center gap-2">
        <button type="button" className="secondary-button" aria-label="Zoom out document" disabled={zoom <= 75} onClick={() => setZoom(value => Math.max(75, value - 25))}>−</button>
        <span aria-live="polite">{zoom}%</span>
        <button type="button" className="secondary-button" aria-label="Zoom in document" disabled={zoom >= 250} onClick={() => setZoom(value => Math.min(250, value + 25))}>+</button>
        <button type="button" className="secondary-button" onClick={() => setZoom(100)}>Fit width</button>
      </div>
    </div>}
    <div className="rc-preview-scroll flex-1 min-h-[280px] overflow-auto bg-slate-200 border border-slate-300 p-3 rounded-b-lg">
      {!file && <p className="text-sm text-slate-500 p-6">Upload an RC image or PDF to preview it here.</p>}
      {loading && <p role="status" className="text-sm p-6">Rendering document preview…</p>}
      {error && <p role="alert" className="text-sm text-red-700 p-6">{error}</p>}
      {picture && <div style={{ width: `${zoom}%`, margin: zoom <= 100 ? '0 auto' : undefined }}><img src={picture} alt={isPdf ? `PDF page ${page} of ${pdf?.numPages}` : 'Document Scan'} className="block bg-white shadow-sm" style={{ width: '100%', maxWidth: 'none' }} /></div>}
    </div>
  </section>;
}
