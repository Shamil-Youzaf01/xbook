import { createWorker } from 'tesseract.js';
import { parseRcText } from './rcOcrParser';
import { openPdf } from './pdfDocument';

export async function scanRc(file: File, progress: (message: string) => void, signal?: AbortSignal) {
  signal?.throwIfAborted();
  let pageLabel = '';
  const worker = await createWorker('eng', 1, {
    workerPath: `${import.meta.env.BASE_URL}ocr/worker.min.js`,
    corePath: `${import.meta.env.BASE_URL}ocr/core`,
    langPath: `${import.meta.env.BASE_URL}ocr/lang`,
    logger: message => progress(`${pageLabel}${message.status} ${Math.round((message.progress || 0) * 100)}%`),
  });
  const cancel = () => { void worker.terminate(); };
  signal?.addEventListener('abort', cancel, { once: true });
  let text = '';
  let preview = '';
  const pages: { number: number; text: string }[] = [];
  try {
    signal?.throwIfAborted();
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
      const task = await openPdf(file);
      try {
        const document = await task.promise;
        if (document.numPages > 25) throw new Error('Choose an RC PDF with no more than 25 pages. Split larger documents into smaller files.');
        for (let index = 1; index <= document.numPages; index++) {
          signal?.throwIfAborted();
          pageLabel = `Page ${index} of ${document.numPages}: `;
          progress(`${pageLabel}rendering`);
          const page = await document.getPage(index);
          const original = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: Math.min(2, 2400 / Math.max(original.width, original.height)) });
          const canvas = window.document.createElement('canvas');
          canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
          await page.render({ canvas, viewport }).promise;
          const picture = canvas.toDataURL('image/png');
          if (!preview) preview = picture;
          const pageText = (await worker.recognize(picture)).data.text;
          pages.push({ number: index, text: pageText });
          text += pageText + '\n';
          canvas.width = 0; canvas.height = 0; page.cleanup();
        }
      } finally { await task.destroy(); }
    } else {
      const bitmap = await createImageBitmap(file);
      try {
        const scale = Math.min(1, 3000 / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(bitmap.width * scale); canvas.height = Math.ceil(bitmap.height * scale);
        const context = canvas.getContext('2d')!;
        context.fillStyle = 'white'; context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        preview = canvas.toDataURL('image/png');
        text = (await worker.recognize(preview)).data.text;
        pages.push({ number: 1, text });
      } finally { bitmap.close(); }
    }
    return { text, preview, pages, fields: parseRcText(text) };
  } finally { signal?.removeEventListener('abort', cancel); await worker.terminate(); }
}
