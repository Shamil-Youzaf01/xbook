const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

export function normalizeMonthYear(value = ''): string | undefined {
  const text = value.trim().toUpperCase();
  if (!text) return '';
  const iso = text.match(/^((?:19|20)\d{2})-(\d{1,2})(?:-(\d{1,2}))?$/);
  const local = text.match(/^(?:(\d{1,2})\s*[-/.]\s*)?(\d{1,2}|[A-Z]{3})[-/.\s]+((?:19|20)\d{2})$/);
  if (!iso && !local) return;
  const monthText = iso?.[2] ?? local![2];
  const year = iso?.[1] ?? local![3];
  const month = /^\d+$/.test(monthText) ? Number(monthText) : months.indexOf(monthText) + 1;
  if (month < 1 || month > 12) return;
  const day = iso?.[3] ?? local?.[1];
  if (day && (Number(day) < 1 || Number(day) > new Date(Date.UTC(Number(year), month, 0)).getUTCDate())) return;
  return `${months[month - 1]}-${year}`;
}

export function displayMonthYear(value = '') {
  return normalizeMonthYear(value) ?? value;
}

export const monthYearError = 'Enter a month and year such as OCT-2026 or 10-2026.';
