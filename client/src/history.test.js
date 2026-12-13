import { describe, expect, test } from 'vitest';
import { historyCsv } from './history.js';

const bike = { year: 2021, make: 'Honda', model: 'Rebel 500', nickname: 'Red', vin: '' };
const record = (extra) => ({ date: '2026-06-01', odometer: 3000, services: ['Oil and filter change'], shop: '', cost: null, notes: '', ...extra });

describe('historyCsv', () => {
  test('has the bike, a header row and one row per service', () => {
    const lines = historyCsv(bike, [record(), record({ date: '2026-09-01', odometer: 4200, cost: 89.5, shop: 'Dealer', photo: { contentType: 'image/jpeg' } })]).split('\r\n');
    expect(lines[0]).toBe('Bike,2021 Honda Rebel 500,Red,');
    expect(lines[2]).toBe('Date,Odometer (miles),Work done,Shop,Cost (USD),Notes,Work order photo');
    expect(lines[3]).toBe('2026-06-01,3000,Oil and filter change,Owner,,,');
    expect(lines[4]).toBe('2026-09-01,4200,Oil and filter change,Dealer,89.5,,Yes (in RideReady)');
  });

  test('quotes commas and quotes, and defuses spreadsheet formulas', () => {
    const line = historyCsv(bike, [record({ services: ['Brake pads replaced', 'Brake fluid flush'], notes: 'Said "all good", see receipt', shop: '=HYPERLINK("x")' })]).split('\r\n')[3];
    expect(line).toBe('2026-06-01,3000,Brake pads replaced; Brake fluid flush,"\'=HYPERLINK(""x"")",,"Said ""all good"", see receipt",');
  });
});
