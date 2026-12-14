import { expect, test } from 'vitest';
import { validateEvent } from './events.js';

const ok = { title: 'Bike Night', kind: 'bike-night', date: '2027-01-14', time: '18:30', venue: 'Grill', city: 'Fayetteville', state: 'NC', link: '' };

test('a complete event passes', () => expect(validateEvent(ok, '2027-01-01')).toEqual({}));
test('missing and bad fields', () => {
  const e = validateEvent({ ...ok, title: ' ', date: '2026-12-01', venue: '', city: '', state: '', link: 'example.com' }, '2027-01-01');
  expect(e).toEqual({
    title: 'Event name is required', date: 'The date has already passed', venue: 'Place is required',
    city: 'City is required', state: 'Choose a state', link: 'Link must be a web address starting with https://',
  });
});
test('today is fine', () => expect(validateEvent({ ...ok, date: '2027-01-01' }, '2027-01-01', '09:00')).toEqual({}));
test('today with a start time that has already gone by is refused; later today is fine', () => {
  expect(validateEvent({ ...ok, date: '2027-01-01', time: '09:00' }, '2027-01-01', '14:30')).toEqual({ time: 'That time has already passed' });
  expect(validateEvent({ ...ok, date: '2027-01-01', time: '18:30' }, '2027-01-01', '14:30')).toEqual({});
  expect(validateEvent({ ...ok, date: '2027-01-02', time: '09:00' }, '2027-01-01', '14:30')).toEqual({});
});
test('a start time is required', () => {
  expect(validateEvent({ ...ok, time: '' }, '2027-01-01')).toEqual({ time: 'Choose a start time' });
});
