import { afterEach, describe, expect, test, vi } from 'vitest';
import { findMake, findModel, forgetVehicles, formatCost, formatDate, loadVehicles, maintenancePath } from './vehicles.js';

const MAKES = [
  { make: 'Harley-Davidson', models: [{ model: 'Tri Glide Ultra', type: 'trike' }] },
  { make: 'Honda', models: [{ model: 'Gold Wing Tour', type: 'motorcycle' }] },
];

afterEach(() => {
  vi.unstubAllGlobals();
  forgetVehicles();
});

describe('finding a make and model', () => {
  test('ignores capitals and spaces', () => {
    expect(findMake(MAKES, ' honda ').make).toBe('Honda');
    expect(findModel(MAKES, 'HARLEY-DAVIDSON', 'tri glide ultra')).toEqual({ model: 'Tri Glide Ultra', type: 'trike' });
  });

  test('null for anything not listed, or before the list has loaded', () => {
    expect(findMake(MAKES, 'Triumph')).toBeNull();
    expect(findModel(MAKES, 'Honda', 'Civic')).toBeNull();
    expect(findModel(undefined, 'Honda', 'Gold Wing Tour')).toBeNull();
  });
});

test('maintenancePath encodes spaces and symbols', () => {
  expect(maintenancePath('Can-Am', 'Spyder RT')).toBe('/maintenance?make=Can-Am&model=Spyder+RT');
});

test('formatCost and formatDate', () => {
  expect(formatCost(1149.99)).toBe('$1,149.99');
  expect(formatCost(389)).toBe('$389.00');
  expect(formatDate('2024-07-11')).toBe('Jul 11, 2024');
  expect(formatDate('not a date')).toBe('not a date');
});

describe('loadVehicles', () => {
  const reply = (body, status = 200) =>
    vi.fn(async () => new Response(JSON.stringify(body), { status }));

  test('asks the server once and shares the answer', async () => {
    const fetch = reply({ makes: MAKES });
    vi.stubGlobal('fetch', fetch);
    expect(await loadVehicles()).toEqual(MAKES);
    expect(await loadVehicles()).toEqual(MAKES);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(String(fetch.mock.calls[0][0])).toMatch(/\/api\/vehicles$/);
  });

  test('a failure is not kept, so the next screen tries again', async () => {
    vi.stubGlobal('fetch', reply({ message: 'down' }, 500));
    await expect(loadVehicles()).rejects.toThrow('Something went wrong on our side');
    const fetch = reply({ makes: MAKES });
    vi.stubGlobal('fetch', fetch);
    expect(await loadVehicles()).toEqual(MAKES);
  });

  test('an unreadable reply is an error, not an empty list', async () => {
    vi.stubGlobal('fetch', reply({ nope: true }));
    await expect(loadVehicles()).rejects.toThrow("We couldn't read the list of vehicles.");
  });
});
