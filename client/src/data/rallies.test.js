import { describe, expect, test } from 'vitest';
import { dateRange, RALLIES, upcomingRallies } from './rallies.js';

describe('rallies', () => {
  test('dateRange', () => {
    expect(dateRange('2027-03-05', '2027-03-14')).toBe('Mar 5–14, 2027');
    expect(dateRange('2027-04-28', '2027-05-02')).toBe('Apr 28 – May 2, 2027');
    expect(dateRange('2027-12-30', '2028-01-02')).toBe('Dec 30, 2027 – Jan 2, 2028');
    expect(dateRange('2027-06-01', '2027-06-01')).toBe('Jun 1, 2027');
  });

  test('upcoming: ended ones drop off, soonest first, unannounced ones in their usual place', () => {
    const names = upcomingRallies('2027-05-01').map((r) => r.name);
    expect(names[0]).toBe('Thunder Beach Spring Rally'); // ends May 2
    expect(names).not.toContain('Daytona Bike Week');
    expect(names.indexOf('Myrtle Beach Bike Week (Spring Rally)')).toBe(1);
    expect(upcomingRallies('2028-01-01')).toEqual([]);
  });

  test('every rally has a link, a state and either dates or usual timing', () => {
    for (const r of RALLIES) {
      expect(r.url).toMatch(/^https:\/\//);
      expect(r.state).toMatch(/^[A-Z]{2}$/);
      expect(Boolean(r.start) || Boolean(r.usual)).toBe(true);
      expect(r.end >= (r.start ?? r.sortDate)).toBe(true);
    }
  });
});
