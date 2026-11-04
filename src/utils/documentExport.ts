import { zipSync } from 'fflate';
import { ExportCase, VehicleItem } from '../types/exportTypes';

export function documentFilename(invoice: ExportCase, kind: string, vehicle?: VehicleItem) {
  const number = invoice.stage === 'PROFORMA' ? invoice.proformaNo : invoice.commercialInvoiceNo;
  const identity = vehicle ? vehicle.chassisNo || vehicle.modelName : '';
  return [number, kind, identity].filter(Boolean).join('_').replace(/[^a-zA-Z0-9._-]/g, '_') + '.pdf';
}

function documentHtml(element: HTMLElement) {
  const clone = element.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('.no-print,script').forEach(node => node.remove());
  const images: Record<string, string> = {};
  const imageUrls = new Map<string, string>();
  clone.querySelectorAll('img').forEach(image => {
    const dataUrl = image.getAttribute('src') || '';
    if (!dataUrl.startsWith('data:image/')) return;
    let url = imageUrls.get(dataUrl);
    if (!url) { url = `https://document-assets.invalid/${imageUrls.size}`; imageUrls.set(dataUrl, url); images[url] = dataUrl; }
    image.setAttribute('src', url);
  });
  const css = [...document.styleSheets].flatMap(sheet => { try { return [...sheet.cssRules].map(rule => rule.cssText); } catch { return []; } }).join('\n');
  return { html: `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: https://document-assets.invalid; style-src 'unsafe-inline'; font-src data:;"><style>${css}</style></head><body><div class="document-studio">${clone.innerHTML}</div></body></html>`, images };
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = name;
  document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadDocuments(documents: { element: HTMLElement; filename: string }[], zipName: string, onProgress: (message: string) => void) {
  const files: Record<string, Uint8Array> = {};
  for (const [index, doc] of documents.entries()) {
    onProgress(`Generating PDF ${index + 1} of ${documents.length}…`);
    let response: Response;
    try { response = await fetch('/api/documents/pdf', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(documentHtml(doc.element)) }); }
    catch { throw new Error('Could not reach the PDF service. Restart the application with npm run dev and try again.'); }
    if (!response.ok) {
      const contentType = response.headers.get('content-type') || '';
      const body = contentType.includes('application/json') ? await response.json().catch(() => ({})) : {};
      throw new Error(body.error || (response.status === 404 ? 'The PDF service is not running. Restart the application with npm run dev and try again.' : `PDF download failed (${response.status}).`));
    }
    files[doc.filename] = new Uint8Array(await response.arrayBuffer());
  }
  if (documents.length === 1) saveBlob(new Blob([files[documents[0].filename] as BlobPart], { type: 'application/pdf' }), documents[0].filename);
  else saveBlob(new Blob([zipSync(files, { level: 1 }) as BlobPart], { type: 'application/zip' }), zipName);
}

export async function downloadCombinedPdf(documents: { element: HTMLElement }[], filename: string, onProgress: (message: string) => void) {
  onProgress(`Combining ${documents.length} documents into one PDF…`);
  const wrapper = document.createElement('div');
  for (const document of documents) {
    const clone = document.element.cloneNode(true) as HTMLElement;
    clone.classList.remove('no-print', 'document-offscreen'); clone.classList.add('document-preview');
    wrapper.appendChild(clone);
  }
  const response = await fetch('/api/documents/pdf', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(documentHtml(wrapper)) });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || `Combined PDF download failed (${response.status}).`);
  }
  saveBlob(new Blob([await response.arrayBuffer()], { type: 'application/pdf' }), filename);
}
