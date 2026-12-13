import { eventEndsAt, localTimeToUtc, STATE_TIME_ZONES } from '../../utils/eventTime.js';
import { US_STATES } from '../../data/states.js';

const day = (iso) => new Date(`${iso}T00:00:00Z`); // how the Event model stores a date

test('every state has a time zone that Node knows', () => {
  expect(Object.keys(STATE_TIME_ZONES).sort()).toEqual(Object.keys(US_STATES).sort());
  for (const zone of Object.values(STATE_TIME_ZONES)) {
    expect(() => new Intl.DateTimeFormat('en-US', { timeZone: zone })).not.toThrow();
  }
});

test('a start time is read in the event state\'s own time zone', () => {
  // NC in winter is UTC-5; CA in summer is UTC-7.
  expect(eventEndsAt({ date: day('2027-01-09'), time: '18:30', state: 'NC' }).toISOString()).toBe('2027-01-09T23:30:00.000Z');
  expect(eventEndsAt({ date: day('2027-07-04'), time: '09:00', state: 'CA' }).toISOString()).toBe('2027-07-04T16:00:00.000Z');
  // Texas is Central; Arizona doesn't change its clocks (UTC-7 all year).
  expect(eventEndsAt({ date: day('2027-07-04'), time: '19:00', state: 'TX' }).toISOString()).toBe('2027-07-05T00:00:00.000Z');
  expect(eventEndsAt({ date: day('2027-07-04'), time: '19:00', state: 'AZ' }).toISOString()).toBe('2027-07-05T02:00:00.000Z');
  expect(eventEndsAt({ date: day('2027-01-04'), time: '19:00', state: 'AZ' }).toISOString()).toBe('2027-01-05T02:00:00.000Z');
});

test('with no start time, the event lasts until midnight at the end of its day', () => {
  expect(eventEndsAt({ date: day('2027-06-25'), time: '', state: 'NC' }).toISOString()).toBe('2027-06-26T04:00:00.000Z');
  expect(eventEndsAt({ date: day('2027-12-31'), time: '', state: 'HI' }).toISOString()).toBe('2028-01-01T10:00:00.000Z');
});

test('days the clocks change land on the right side', () => {
  // 2027-03-14: US clocks go forward at 2:00. 1:30 is still EST, 3:30 is EDT.
  expect(localTimeToUtc('2027-03-14', '01:30', 'America/New_York').toISOString()).toBe('2027-03-14T06:30:00.000Z');
  expect(localTimeToUtc('2027-03-14', '03:30', 'America/New_York').toISOString()).toBe('2027-03-14T07:30:00.000Z');
  // 2027-11-07: clocks go back. Evening is EST again.
  expect(localTimeToUtc('2027-11-07', '18:00', 'America/New_York').toISOString()).toBe('2027-11-07T23:00:00.000Z');
});
