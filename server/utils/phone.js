// Phone numbers, stored in one standard form (E.164), e.g. +19105551234, so
// "910-555-1234", "(910) 555 1234" and "+1 910 555 1234" are all the same
// number. US/Canada numbers can be typed without +1; anywhere else needs
// the + and country code.

export const PHONE_MESSAGE = 'Enter a mobile number like 910-555-1234 (or +44 7700 900123 outside the US and Canada)';

export function normalizePhone(input) {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!/^\+?[\d\s().-]+$/.test(trimmed)) return null; // only digits and the usual separators
  const digits = trimmed.replace(/\D/g, '');
  if (trimmed.startsWith('+')) {
    // Country code first (never 0), 8 to 15 digits in all.
    if (!/^[1-9]\d{7,14}$/.test(digits)) return null;
    if (digits.startsWith('1') && !/^1[2-9]\d{2}[2-9]\d{6}$/.test(digits)) return null;
    return `+${digits}`;
  }
  // US/Canada: area code and exchange can't start with 0 or 1.
  const national = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(national)) return null;
  return `+1${national}`;
}

// "•••-•••-1234": enough for a rider to recognise their own number.
export const maskPhone = (phone) => (phone ? `•••-•••-${phone.slice(-4)}` : '');
