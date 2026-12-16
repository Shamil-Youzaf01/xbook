import { useState } from 'react';
import { monthYearError, normalizeMonthYear } from '../utils/monthYear';
import { FormField } from './FormField';

export function MonthYearField({ label, value = '', onChange }: {
  label: string; value?: string; onChange: (value: string) => void;
}) {
  const [visited, setVisited] = useState(false);
  const normalized = normalizeMonthYear(value);
  return <FormField label={label} value={value} onChange={onChange}
    hint="Example: OCT-2026"
    error={visited && normalized === undefined ? monthYearError : undefined}
    onBlur={() => {
      setVisited(true);
      if (normalized !== undefined && normalized !== value) onChange(normalized);
    }} />;
}
