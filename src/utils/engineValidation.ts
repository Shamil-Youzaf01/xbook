export function validateEngineNumber(value: string): string | null {
  const number = value.trim().toUpperCase();
  if (!number) return 'Engine number is required.';
  if (!/^(?=.*[A-Z])(?=.*\d)\*?[A-Z0-9]+(?:[-/*][A-Z0-9]+)*\*?$/.test(number)) {
    return 'Engine number must contain both letters and digits. Enter the stamped identifier, not a fuel description.';
  }
  const compact = number.replace(/[-/*]/g, '');
  if (/^(?:PETROL|DIESEL|GASOLINE|ETHANOL|CNG|LPG|FUEL)/.test(compact)) {
    return 'Fuel descriptions are not engine numbers. Check the Engine No. on the RC.';
  }
  if (/^(?:(?:PETROL|DIESEL|GASOLINE|ETHANOL|CNG|LPG|FUEL|ENGINE(?:NO|NUMBER)?)(?:E?\d*)?|E(?:5|10|15|20|85|100)|BS[46])$/.test(compact)) {
    return 'Fuel grades such as Petrol (E20) are not engine numbers. Check the Engine No. on the RC.';
  }
  return null;
}

export function normalizeEngineType(value: string): '' | 'PETROL ENGINE' | 'DIESEL ENGINE' {
  const petrol = /\bpetrol\b/i.test(value);
  const diesel = /\bdiesel\b/i.test(value);
  if (petrol === diesel) return '';
  return petrol ? 'PETROL ENGINE' : 'DIESEL ENGINE';
}
