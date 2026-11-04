const ONES = [
  '', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE',
  'TEN', 'ELEVEN', 'TWELVE', 'THIRTEEN', 'FOURTEEN', 'FIFTEEN', 'SIXTEEN',
  'SEVENTEEN', 'EIGHTEEN', 'NINETEEN',
];

const TENS = [
  '', '', 'TWENTY', 'THIRTY', 'FORTY', 'FIFTY', 'SIXTY', 'SEVENTY', 'EIGHTY', 'NINETY',
];

function convertLessThanOneThousand(num: number): string {
  let current = '';

  if (num >= 100) {
    current += ONES[Math.floor(num / 100)] + ' HUNDRED ';
    num %= 100;
  }

  if (num >= 20) {
    current += TENS[Math.floor(num / 10)] + (num % 10 !== 0 ? '-' + ONES[num % 10] : '');
  } else if (num > 0) {
    current += ONES[num];
  }

  return current.trim();
}

/**
 * Converts a numeric amount to English words in standard invoice notation.
 * e.g., 22000 => "TWENTY-TWO THOUSAND TWO HUNDRED US DOLLARS ONLY."
 */
export function numberToWordsUSD(amount: number): string {
  if (amount === 0) return 'ZERO US DOLLARS ONLY.';

  const isNegative = amount < 0;
  const absAmount = Math.abs(amount);
  const dollars = Math.floor(absAmount);
  const cents = Math.round((absAmount - dollars) * 100);

  let words = '';

  const billions = Math.floor(dollars / 1000000000);
  const millions = Math.floor((dollars % 1000000000) / 1000000);
  const thousands = Math.floor((dollars % 1000000) / 1000);
  const remainder = dollars % 1000;

  if (billions > 0) {
    words += convertLessThanOneThousand(billions) + ' BILLION ';
  }
  if (millions > 0) {
    words += convertLessThanOneThousand(millions) + ' MILLION ';
  }
  if (thousands > 0) {
    words += convertLessThanOneThousand(thousands) + ' THOUSAND ';
  }
  if (remainder > 0) {
    words += convertLessThanOneThousand(remainder);
  }

  words = words.trim();

  let result = words + ' US DOLLARS';

  if (cents > 0) {
    result += ' AND ' + convertLessThanOneThousand(cents) + ' CENTS';
  }

  result += ' ONLY.';

  return (isNegative ? 'MINUS ' : '') + result;
}
