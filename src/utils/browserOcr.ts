import { createWorker } from 'tesseract.js';
import { parseRcText } from './rcOcrParser';

export async function scanRc(file: File, progress: (message: string) => void, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const worker = await createWorker('eng', 1, {
    workerPath: `${import.meta.env.BASE_URL}ocr/worker.min.js`,
    corePath: `${import.meta.env.BASE_URL}ocr/core`,
    langPath: `${import.meta.env.BASE_URL}ocr/lang`,
    logger: message => progress(`${message.status} ${Math.round((message.progress || 0) * 100)}%`),
  });
  const cancel = () => { void worker.terminate(); };
  signal?.addEventListener('abort', cancel, { once: true });
  let text = '';
  let preview = '';
  try {
    signal?.throwIfAborted();
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
      const pdfjs = await import('pdfjs-dist');
      const { default: workerUrl } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
      const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false });
      try {
        const document = await task.promise;
        if (document.numPages > 5) throw new Error('Choose an RC PDF with no more than 5 pages.');
        for (let index = 1; index <= document.numPages; index++) {
          signal?.throwIfAborted();
          progress(`Reading PDF page ${index} of ${document.numPages}`);
          const page = await document.getPage(index);
          const original = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: Math.min(2, 2400 / Math.max(original.width, original.height)) });
          const canvas = window.document.createElement('canvas');
          canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
          await page.render({ canvas, viewport }).promise;
          const picture = canvas.toDataURL('image/png');
          if (!preview) preview = picture;
          text += (await worker.recognize(picture)).data.text + '\n';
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
      } finally { bitmap.close(); }
    }
    return { text, preview, fields: parseRcText(text) };
  } finally { signal?.removeEventListener('abort', cancel); await worker.terminate(); }
}
