import type { ItemType } from '../types/exportTypes';

export function vinError(value: string, type: ItemType) {
  if (type !== 'car' && type !== 'motorcycle' && type !== 'scooter') return;
  if (!value) return 'Enter the 17-character chassis number.';
  if (/[^A-Z0-9]/.test(value)) return 'Use only letters A-Z and digits 0-9, without spaces or symbols.';
  if (value.length !== 17) return 'Chassis number must be exactly 17 characters.';
}

export interface VinValidationResult {
  isValidVin17: boolean;
  warnings: string[];
  errors: string[];
}

/**
 * Validates vehicle Chassis / VIN number according to ISO 3779 standard.
 * Standard modern vehicles have 17 alphanumeric chars (letters I, O, Q are prohibited).
 * Older bikes or vintage models may have shorter identifiers, so warnings are issued.
 */
export function validateChassisNumber(chassisNo: string): VinValidationResult {
  const warnings: string[] = [];
  const errors: string[] = [];

  const clean = (chassisNo || '').trim().toUpperCase();

  if (!clean) {
    errors.push('Chassis number is required for vehicle units.');
    return { isValidVin17: false, warnings, errors };
  }

  // Check for forbidden characters in standard 17-char VINs: I, O, Q
  const forbiddenChars = ['I', 'O', 'Q'].filter((char) => clean.includes(char));
  if (forbiddenChars.length > 0) {
    warnings.push(
      `Standard 17-char VINs do not use letters (${forbiddenChars.join(', ')}). Verify if this is correct or misread from OCR.`
    );
  }

  if (clean.length === 17) {
    // Exactly 17 chars
    const isValidFormat = /^[A-HJ-NPR-Z0-9]{17}$/.test(clean);
    if (!isValidFormat && forbiddenChars.length === 0) {
      warnings.push('Chassis number contains special characters or lowercase letters.');
    }
    return {
      isValidVin17: isValidFormat,
      warnings,
      errors,
    };
  } else if (clean.length < 17) {
    warnings.push(
      `Chassis number is ${clean.length} characters (standard modern VIN is 17). Allowed for motorcycles and vintage models, but please verify with RC book/Form 21.`
    );
    return {
      isValidVin17: false,
      warnings,
      errors,
    };
  } else {
    warnings.push(
      `Chassis number exceeds 17 characters (${clean.length} characters). Please check for extra spaces or prefix codes.`
    );
    return {
      isValidVin17: false,
      warnings,
      errors,
    };
  }
}

/**
 * Checks for duplicate engine or chassis numbers across the items array
 */
export function checkDuplicates(
  items: { id: string; chassisNo?: string; engineNo?: string }[],
  currentItemId?: string
): { duplicateChassis: boolean; duplicateEngine: boolean; message?: string } {
  const chassisCounts = new Map<string, number>();
  const engineCounts = new Map<string, number>();

  for (const item of items) {
    if (item.chassisNo) {
      const c = item.chassisNo.trim().toUpperCase();
      chassisCounts.set(c, (chassisCounts.get(c) || 0) + 1);
    }
    if (item.engineNo) {
      const e = item.engineNo.trim().toUpperCase();
      engineCounts.set(e, (engineCounts.get(e) || 0) + 1);
    }
  }

  let dupChassis = false;
  let dupEngine = false;
  let msg = '';

  for (const [chassis, count] of chassisCounts.entries()) {
    if (count > 1) {
      dupChassis = true;
      msg += `Duplicate Chassis No. detected: ${chassis}. `;
    }
  }

  for (const [engine, count] of engineCounts.entries()) {
    if (count > 1) {
      dupEngine = true;
      msg += `Duplicate Engine No. detected: ${engine}. `;
    }
  }

  return {
    duplicateChassis: dupChassis,
    duplicateEngine: dupEngine,
    message: msg.trim() || undefined,
  };
}
