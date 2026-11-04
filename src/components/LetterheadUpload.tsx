import { useState } from 'react';
import { LoaderCircle, Upload, Trash2 } from 'lucide-react';
import { LetterheadImage } from '../types/exportTypes';

export function LetterheadUpload({ kind, value, onChange }: { kind: 'header' | 'footer' | 'seal'; value?: LetterheadImage; onChange: (image?: LetterheadImage) => void }) {
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const size = kind === 'header' ? '194 × 40 mm · 2291 × 472 px at 300 DPI' : kind === 'footer' ? '194 × 10 mm · 2291 × 118 px at 300 DPI' : 'Recommended: transparent PNG · approximately 600 × 300 px';
  async function upload(file?: File) {
    if (!file) return;
    setError('');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { setError('Choose a PNG, JPEG, or WebP image.'); return; }
    if (file.size > 1024 * 1024) { setError('Choose an image smaller than 1 MB so it can be saved in this browser.'); return; }
    try {
      setUploading(true);
      const dataUrl = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(file); });
      const image = new Image(); image.src = dataUrl; await image.decode();
      onChange({ dataUrl, name: file.name, width: image.naturalWidth, height: image.naturalHeight });
    } catch { setError('This image could not be opened. Try another file.'); }
    finally { setUploading(false); }
  }
  return <div className="letterhead-upload"><div><h3 className="font-semibold capitalize">{kind} image</h3><p className="muted mt-1">{size}</p></div>
    {value ? <div className={`letterhead-upload-preview ${kind}`}><img src={value.dataUrl} alt={`Uploaded ${kind}`} /></div> : <div className="letterhead-upload-empty">{kind === 'seal' ? 'No seal/signature image uploaded' : `Default blue ${kind} will be used`}</div>}
    {value && <p className="muted">{value.name} · {value.width} × {value.height} px</p>}
    <div className="flex items-center gap-3"><label className={`secondary-button cursor-pointer ${uploading ? 'opacity-60 pointer-events-none' : ''}`}>{uploading ? <LoaderCircle size={15} className="spin" /> : <Upload size={15} />}{uploading ? 'Processing…' : `Upload ${kind}`}<input disabled={uploading} aria-label={`Upload ${kind} image`} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={e => { void upload(e.target.files?.[0]); e.target.value = ''; }} /></label>{value && <button type="button" className="secondary-button" onClick={() => onChange(undefined)} disabled={uploading}><Trash2 size={15} />Remove</button>}</div>
    {error && <p role="alert" className="text-red-600 text-xs">{error}</p>}
  </div>;
}
