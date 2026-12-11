import { describe, expect, test } from 'vitest';
import { blankService, chosenServices, toServiceBody, todayLocal, validateService } from './serviceRecords.js';

const NOW = new Date(2026, 11, 11, 9, 30); // Dec 11, 2026, local time
const filled = (extra = {}) => ({ ...blankService({ odometer: 12000 }), date: '2026-12-10', chosen: ['Oil and filter change'], ...extra });

test('todayLocal uses the rider\'s own calendar', () => {
  expect(todayLocal(NOW)).toBe('2026-12-11');
  expect(todayLocal(new Date(2026, 0, 5))).toBe('2026-01-05');
});

test('a blank form starts at today and the bike\'s odometer', () => {
  expect(blankService({ odometer: 12000 })).toMatchObject({ chosen: [], odometer: '12000', date: todayLocal() });
  expect(blankService({ odometer: 0 }).odometer).toBe('');
});

test('chosenServices adds "something else" and drops repeats', () => {
  expect(chosenServices(filled({ other: '  Heated grips ' }))).toEqual(['Oil and filter change', 'Heated grips']);
  expect(chosenServices(filled({ other: 'Oil and filter change' }))).toEqual(['Oil and filter change']);
});

describe('validateService', () => {
  test('a good form has no errors', () => {
    expect(validateService(filled({ cost: '$1,249.95' }), NOW)).toEqual({});
    expect(validateService(filled({ date: '2026-12-11' }), NOW)).toEqual({});
  });

  test.each([
    [{ chosen: [] }, 'services', 'Choose at least one service, or type one under "Something else"'],
    [{ chosen: [], other: 'x'.repeat(101) }, 'other', 'Keep it to 100 characters or fewer'],
    [{ date: '' }, 'date', 'Date is required'],
    [{ date: '2026-12-12' }, 'date', 'Date cannot be in the future'],
    [{ odometer: '' }, 'odometer', 'Odometer is required'],
    [{ odometer: '12.5' }, 'odometer', 'Odometer must be a whole number of miles'],
    [{ odometer: '1,000,001' }, 'odometer', 'Odometer must be 1,000,000 miles or less'],
    [{ cost: 'forty' }, 'cost', 'Cost must be an amount in dollars, like 249.95 (up to 100,000)'],
    [{ cost: '1.999' }, 'cost', 'Cost must be an amount in dollars, like 249.95 (up to 100,000)'],
  ])('%j -> %s', (change, field, message) => {
    expect(validateService(filled(change), NOW)[field]).toBe(message);
  });
});

test('toServiceBody sends real numbers and leaves out a blank cost', () => {
  expect(toServiceBody(filled({ odometer: '12,400', cost: '$249.95', shop: ' Dealer ', other: 'Grips' }))).toEqual({
    services: ['Oil and filter change', 'Grips'], date: '2026-12-10', odometer: 12400, cost: 249.95, shop: 'Dealer', notes: '',
  });
  expect(toServiceBody(filled())).not.toHaveProperty('cost');
});
