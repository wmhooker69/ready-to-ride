import { describe, expect, test } from 'vitest';
import { formatPhone, normalizePhone, validateNewPassword, validateSignup } from './validation.js';

describe('phone numbers (same rules as the server)', () => {
  test.each([
    ['910-555-1234', '+19105551234'],
    ['(910) 555 1234', '+19105551234'],
    ['1 910 555 1234', '+19105551234'],
    ['+44 7700 900123', '+447700900123'],
  ])('%s → %s', (input, out) => expect(normalizePhone(input)).toBe(out));

  test.each(['', '555-1234', '010-555-1234', 'call me', '+1 010 555 1234'])('%s is refused', (input) =>
    expect(normalizePhone(input)).toBeNull());

  test('formatPhone', () => {
    expect(formatPhone('+19105551234')).toBe('(910) 555-1234');
    expect(formatPhone('+447700900123')).toBe('+447700900123');
    expect(formatPhone(undefined)).toBe('');
  });
});

describe('signup form', () => {
  const ok = { displayName: 'Ann', email: 'ann@example.com', password: 'correct-horse' };
  test('phone is optional', () => {
    expect(validateSignup(ok)).toEqual({});
    expect(validateSignup({ ...ok, phone: '  ' })).toEqual({});
    expect(validateSignup({ ...ok, phone: '910-555-1234' })).toEqual({});
  });
  test('but must be a real number if given', () => {
    expect(validateSignup({ ...ok, phone: '555-1234' }).phone).toMatch(/^Enter a mobile number/);
  });
  test('new password rules', () => {
    expect(validateNewPassword('')).toBe('Password is required');
    expect(validateNewPassword('short')).toBe('Password must be at least 8 characters (yours has 5)');
    expect(validateNewPassword('long-enough')).toBeNull();
  });
});
