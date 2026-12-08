import { useEffect, useState } from 'react';

type Props = {
  label: string; value: string | number; onChange: (value: string) => void;
  required?: boolean; multiline?: boolean; type?: string; min?: number; max?: number;
};

export function FormField({ label, value, onChange, required, multiline, type = 'text', min, max }: Props) {
  const [text, setText] = useState(String(value));
  useEffect(() => { if (type !== 'number' || Number(text) !== Number(value)) setText(String(value)); }, [value, type]);
  return <label className="field"><span>{label}{required && ' *'}</span>{multiline
    ? <textarea value={value} onChange={e => onChange(e.target.value)} required={required} rows={3} />
    : <input type={type} value={type === 'number' ? text : value} onFocus={e => { if (type === 'number' && Number(e.target.value) === 0) { setText(''); e.target.select(); } }} onBlur={() => { if (type === 'number' && text === '') setText(String(value)); }} onChange={e => { setText(e.target.value); onChange(e.target.value); }} required={required} min={min} max={max} step={type === 'number' ? 'any' : undefined} />}</label>;
}
