import { Search, X } from 'lucide-react';

export function SearchField({ label, placeholder, value, onChange }: { label: string; placeholder: string; value: string; onChange: (value: string) => void }) {
  return <div className="search-field"><Search size={17} aria-hidden="true" /><input type="search" aria-label={label} placeholder={placeholder} value={value} onChange={e => onChange(e.target.value)} />{value && <button type="button" aria-label={`Clear ${label.toLowerCase()}`} onClick={() => onChange('')}><X size={16} /></button>}</div>;
}
