import { describe, expect, test } from 'vitest';
import { normalizeRecalls } from './recalls.js';

describe('normalizeRecalls', () => {
  test('count 0 is the empty state', () => {
    expect(normalizeRecalls({ count: 0, results: [] })).toEqual({ count: 0, recalls: [] });
  });

  test('reads the expected { count, results } shape', () => {
    const { count, recalls } = normalizeRecalls({
      count: 1,
      results: [{ component: 'BRAKES', summary: ' Brake line may leak. ', remedy: 'Dealers will replace the line.', campaignNumber: '21V123000' }],
    });
    expect(count).toBe(1);
    expect(recalls[0]).toEqual({
      key: '21V123000',
      campaignNumber: '21V123000',
      component: 'BRAKES',
      summary: 'Brake line may leak.',
      remedy: 'Dealers will replace the line.',
      doNotRide: false,
    });
  });

  test("reads NHTSA's own spelling too", () => {
    const { count, recalls } = normalizeRecalls({
      Count: 2,
      Message: 'Results returned successfully',
      results: [
        { NHTSACampaignNumber: '16V001000', Component: 'STEERING', Summary: 'S1', Remedy: 'R1' },
        { NHTSACampaignNumber: '17V002000', Component: 'FUEL SYSTEM', Summary: 'S2', Remedy: 'R2' },
      ],
    });
    expect(count).toBe(2);
    expect(recalls.map((r) => r.component)).toEqual(['STEERING', 'FUEL SYSTEM']);
  });

  test('fills in missing or blank fields with readable text, never null or objects', () => {
    const { recalls } = normalizeRecalls({ count: 1, results: [{ Summary: '   ', Remedy: { nested: true } }] });
    expect(recalls[0]).toMatchObject({ component: 'Component not listed', summary: 'Not provided.', remedy: 'Not provided.' });
    expect(recalls[0].key).toBe('recall-0');
  });

  test('a "do not ride" recall is marked, from our server or from NHTSA', () => {
    const { recalls } = normalizeRecalls({ results: [{ doNotRide: true }, { parkIt: true }, { parkIt: false }, {}] });
    expect(recalls.map((r) => r.doNotRide)).toEqual([true, true, false, false]);
  });

  test('without a count, counts the results', () => {
    expect(normalizeRecalls({ results: [{ component: 'A' }] }).count).toBe(1);
    expect(normalizeRecalls({}).count).toBe(0);
  });

  test.each([
    ['null', null],
    ['an array', []],
    ['text', 'oops'],
    ['results that is not a list', { count: 1, results: 'many' }],
    ['a count with no results', { count: 3, results: [] }],
  ])('turns %s into a friendly error, not raw data', (label, data) => {
    let error;
    try {
      normalizeRecalls(data);
    } catch (err) {
      error = err;
    }
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe("We got an answer about recalls that we couldn't read. Please try again.");
  });
});
