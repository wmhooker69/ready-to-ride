// Same rules as the server (server/routes/auth.js and models/User.js), so
// the form catches mistakes before sending. The server still checks too.

// Same pattern as EMAIL_PATTERN in the server's models/User.js.
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const PASSWORD_MIN = 8;
// bcrypt only uses the first 72 bytes, so the server refuses longer ones.
export const PASSWORD_MAX_BYTES = 72;
export const NAME_MAX = 100;

const byteLength = (text) => new TextEncoder().encode(text).length;

// Same rules as the server's utils/phone.js: +19105551234 form, or null.
// US/Canada numbers can be typed without +1; others need + and the country code.
export const PHONE_MESSAGE = 'Enter a mobile number like 910-555-1234 (or +44 7700 900123 outside the US and Canada)';
export function normalizePhone(input) {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!/^\+?[\d\s().-]+$/.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, '');
  if (trimmed.startsWith('+')) {
    if (!/^[1-9]\d{7,14}$/.test(digits)) return null;
    if (digits.startsWith('1') && !/^1[2-9]\d{2}[2-9]\d{6}$/.test(digits)) return null;
    return `+${digits}`;
  }
  const national = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(national)) return null;
  return `+1${national}`;
}

// "(910) 555-1234" for US/Canada numbers, otherwise as stored.
export const formatPhone = (phone) =>
  /^\+1\d{10}$/.test(phone ?? '') ? `(${phone.slice(2, 5)}) ${phone.slice(5, 8)}-${phone.slice(8)}` : phone ?? '';

export function validateNewPassword(password) {
  if (password === '') return 'Password is required';
  if (password.length < PASSWORD_MIN) return `Password must be at least ${PASSWORD_MIN} characters (yours has ${password.length})`;
  if (byteLength(password) > PASSWORD_MAX_BYTES) return `Password must be ${PASSWORD_MAX_BYTES} characters or fewer`;
  return null;
}

// Returns { field: message } for every problem; empty object means valid.
export function validateSignup({ displayName, email, password, phone = '' }) {
  const errors = {};

  if (displayName.trim() === '') errors.displayName = 'Display name is required';
  else if (displayName.trim().length > NAME_MAX) {
    errors.displayName = `Display name must be ${NAME_MAX} characters or fewer`;
  }

  if (email.trim() === '') errors.email = 'Email is required';
  else if (!EMAIL_PATTERN.test(email.trim())) {
    errors.email = 'Enter a valid email address, for example ada@example.com';
  }

  const passwordError = validateNewPassword(password);
  if (passwordError) errors.password = passwordError;

  // Optional, but if given it has to be a real mobile number.
  if (phone.trim() !== '' && normalizePhone(phone) === null) errors.phone = PHONE_MESSAGE;

  return errors;
}
