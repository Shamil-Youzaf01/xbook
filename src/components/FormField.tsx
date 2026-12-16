import { useEffect, useId, useState } from 'react';

type Props = {
  label: string; value: string | number; onChange: (value: string) => void;
  hint?: string; error?: string; required?: boolean; multiline?: boolean; type?: string; min?: number; max?: number;
  onBlur?: () => void;
};

export function FormField({ label, value, onChange, required, multiline, type = 'text', min, max, hint, error, onBlur }: Props) {
  const id = useId();
  const description = hint || error ? id + '-description' : undefined;
  const [text, setText] = useState(String(value));
  useEffect(() => { if (type !== 'number' || Number(text) !== Number(value)) setText(String(value)); }, [value, type]);
  return <label className="field"><span>{label}{required && ' *'}</span>{multiline
    ? <textarea aria-describedby={description} aria-invalid={Boolean(error)} value={value} onChange={e => onChange(e.target.value)} required={required} rows={3} />
    : <input aria-describedby={description} aria-invalid={Boolean(error)} type={type} value={type === 'number' ? text : value} onFocus={e => { if (type === 'number' && Number(e.target.value) === 0) { setText(''); e.target.select(); } }} onBlur={() => { if (type === 'number' && text === '') setText(String(value)); onBlur?.(); }} onChange={e => { setText(e.target.value); onChange(e.target.value); }} required={required} min={min} max={max} step={type === 'number' ? 'any' : undefined} />}{(hint || error) && <small id={description} className={error ? 'field-error' : 'muted'}>{error || hint}</small>}</label>;
}
