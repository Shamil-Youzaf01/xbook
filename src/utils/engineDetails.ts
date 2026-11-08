/** Accept older values such as "2500 CC DIESEL ENGINE" without duplicating units or fuel. */
export function splitEngineDetails(cc = '', engineType = '') {
  const capacity = cc.trim().replace(/^CC\s*:\s*/i, '');
  const match = capacity.match(/^(\d+(?:\.\d+)?)\s*(?:CC\b)?\s*(.*)$/i);
  return {
    cc: match ? match[1] : capacity,
    engineType: (engineType.trim() || match?.[2] || '').replace(/^ENGINE TYPE\s*:\s*/i, '').trim().toUpperCase(),
  };
}

export function formatEngineDetails(cc = '', engineType = '') {
  const details = splitEngineDetails(cc, engineType);
  return [details.cc && `${details.cc} CC`, details.engineType].filter(Boolean).join(' ');
}
