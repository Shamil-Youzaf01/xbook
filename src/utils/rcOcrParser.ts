import { normalizeEngineType, validateEngineNumber } from './engineValidation';
// Read labelled RC fields only. Never invent missing identifiers, prices or weights.
const labels = {
  make: 'maker[’\x27]s?\\s*name|maker\\s*name|manufacturer(?:\\s*name)?|make',
  modelName: 'maker[’\x27]s?\\s*class|model(?:\\s*name)?|maker\\s*model',
  chassisNo: 'chassis\\s*(?:number|no\\.?)|chassis(?=\\s*[:=])|vin',
  engineNo: 'engine\\s*(?:number|no\\.?)',
  manufacturingMonthYear: 'month\\s*(?:and|&|/)\\s*year\\s*(?:of\\s*)?(?:mfg|manufacture)|mfg\\.?\\s*(?:date|month|year)?|manufactur(?:ing|e)\\s*(?:date|month|year)',
  registrationMonthYear: 'date\\s*of\\s*(?:first\\s*)?registration|(?:first\\s*)?registration\\s*(?:date|month\\s*[/&]\\s*year)|regn\\.?\\s*date',
  colour: 'colou?r',
  cc: 'cubic\\s*capacity|engine\\s*capacity|cc',
  fuelType: 'fuel(?:\\s*(?:type|used))?|engine\\s*type',
  netWeight: '(?:unladen|net)\\s*(?:weight|wt\\.?)\\s*(?:\\(\\s*kgs?\\.?\\s*\\)|kgs?\\b)?',
  grossWeight: 'gross\\s*(?:vehicle\\s*)?(?:weight|wt\\.?)\\s*(?:\\(\\s*kgs?\\.?\\s*\\)|kgs?\\b)?',
  tempRegNo: '(?:temporary\\s*)?registration\\s*(?:no\\.?|number)|regn\\.?\\s*no\\.?',
};

export function parseRcText(text: string) {
  const clean = text.replace(/\r/g, '').replace(/[\t ]+/g, ' ');
  const allLabels = Object.values(labels).join('|');
  const field = (label: string) => {
    const match = clean.match(new RegExp(`(?:^|\\n|\\s{1,})(?:${label})\\s*[:=.-]?\\s*([^\\n]+)`, 'i'));
    if (!match) return '';
    return match[1].split(new RegExp(`\\s+(?:${allLabels})\\s*[:=]`, 'i'))[0].trim();
  };
  const fields = Object.fromEntries(Object.entries(labels).map(([key, label]) => [key, field(label)])) as Record<keyof typeof labels, string>;
  const identifier = (value: string) => value.replace(/\s/g, '').toUpperCase();
  const manufacture = fields.manufacturingMonthYear.match(/\b(0?[1-9]|1[0-2])\s*[-/.]\s*((?:19|20)\d{2})\b/);
  const registration = fields.registrationMonthYear.match(/^(?:(?:0?[1-9]|[12]\d|3[01])\s*[-/.]\s*)?(0?[1-9]|1[0-2])\s*[-/.]\s*((?:19|20)\d{2})\b/);
  const engineNo = identifier(fields.engineNo);
  const invalidEngine = engineNo ? validateEngineNumber(engineNo) : null;
  const engineType = normalizeEngineType(fields.fuelType);
  return {
    ...fields,
    chassisNo: identifier(fields.chassisNo),
    engineNo: invalidEngine ? '' : engineNo,
    engineNumberWarning: invalidEngine ? 'The scanned Engine No. is not a valid alphanumeric identifier. Enter it manually from the RC; fuel descriptions cannot be used.' : '',
    fuelType: engineType.replace(' ENGINE', ''),
    engineType,
    manufacturingMonthYear: manufacture ? `${manufacture[1].padStart(2, '0')}-${manufacture[2]}` : '',
    registrationMonthYear: registration ? `${registration[1].padStart(2, '0')}-${registration[2]}` : '',
    cc: fields.cc.match(/\d+(?:\.\d+)?/)?.[0] || '',
    netWeight: fields.netWeight.match(/^\d+(?:,\d{3})*(?:\.\d+)?/)?.[0].replace(/,/g, '') || '',
    grossWeight: fields.grossWeight.match(/^\d+(?:,\d{3})*(?:\.\d+)?/)?.[0].replace(/,/g, '') || '',
    itemType: /motorcycle|motor cycle|m-cycle/i.test(clean) ? 'motorcycle' as const : /scooter/i.test(clean) ? 'scooter' as const : 'other' as const,
  };
}
