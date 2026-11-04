type Props = {
  label: string; value: string | number; onChange: (value: string) => void;
  required?: boolean; multiline?: boolean; type?: string; min?: number; max?: number;
};

export function FormField({ label, value, onChange, required, multiline, type = 'text', min, max }: Props) {
  return <label className="field"><span>{label}{required && ' *'}</span>{multiline
    ? <textarea value={value} onChange={e => onChange(e.target.value)} required={required} rows={3} />
    : <input type={type} value={value} onChange={e => onChange(e.target.value)} required={required} min={min} max={max} step={type === 'number' ? 'any' : undefined} />}</label>;
}
