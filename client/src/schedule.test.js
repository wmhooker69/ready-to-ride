import { describe, expect, test } from 'vitest';
import {
  blankDocument, blankTask, describeDocumentDue, describeTaskDue, statusLabel,
  toDocumentBody, toTaskBody, validateDocument, validateTask,
} from './schedule.js';

const NOW = new Date(2026, 11, 11, 9);

test('status labels', () => {
  expect(statusLabel('expired', 'task')).toBe('Overdue');
  expect(statusLabel('expired', 'document')).toBe('Expired');
  expect(statusLabel('urgent', 'task')).toBe('Due this week');
  expect(statusLabel('soon', 'document')).toBe('Expires soon');
  expect(statusLabel('ok', 'task')).toBe('OK');
});

test('describeTaskDue', () => {
  expect(describeTaskDue({ dueDate: '2027-03-03', dueOdometer: 17300, daysLeft: 82, milesLeft: 5300 }))
    .toBe('Due Mar 3, 2027 (in 82 days) or at 17,300 mi (5,300 mi to go), whichever comes first');
  expect(describeTaskDue({ dueDate: '2027-03-03', dueOdometer: 11300, daysLeft: 82, milesLeft: -700 }))
    .toBe('Overdue by 700 mi (was due at 11,300 mi)');
  expect(describeTaskDue({ dueDate: '2026-12-01', dueOdometer: 17300, daysLeft: -10, milesLeft: 400 }))
    .toBe('Overdue since Dec 1, 2026');
  expect(describeTaskDue({ dueDate: '2026-12-11', dueOdometer: 17300, daysLeft: 0, milesLeft: 400 }))
    .toBe('Due today, or at 17,300 mi');
});

test('describeDocumentDue', () => {
  expect(describeDocumentDue({ dueDate: '2027-06-30', daysLeft: 201 })).toBe('Expires Jun 30, 2027 (in 201 days)');
  expect(describeDocumentDue({ dueDate: '2026-12-12', daysLeft: 1 })).toBe('Expires Dec 12, 2026 (in 1 day)');
  expect(describeDocumentDue({ dueDate: '2026-12-11', daysLeft: 0 })).toBe('Expires today');
  expect(describeDocumentDue({ dueDate: '2026-12-01', daysLeft: -10 })).toBe('Expired Dec 1, 2026');
});

describe('task form', () => {
  const good = { ...blankTask({ odometer: 12000 }), title: 'Oil change', intervalMiles: '9,300', intervalMonths: '12', lastDoneDate: '2026-12-01' };

  test('valid, and sent as numbers', () => {
    expect(validateTask(good, NOW)).toEqual({});
    expect(toTaskBody(good)).toEqual({ title: 'Oil change', intervalMiles: 9300, intervalMonths: 12, lastDoneOdometer: 12000, lastDoneDate: '2026-12-01' });
  });

  test.each([
    [{ title: ' ' }, 'title', 'Say what the job is, e.g. Oil change'],
    [{ intervalMiles: '' }, 'intervalMiles', 'Enter how many miles between services'],
    [{ intervalMiles: '0' }, 'intervalMiles', 'Use a whole number from 1 to 100,000'],
    [{ intervalMonths: '1.5' }, 'intervalMonths', 'Use a whole number from 1 to 120'],
    [{ lastDoneOdometer: '' }, 'lastDoneOdometer', 'Enter the odometer when it was last done'],
    [{ lastDoneDate: '2026-12-12' }, 'lastDoneDate', 'Date cannot be in the future'],
  ])('%j', (change, field, message) => {
    expect(validateTask({ ...good, ...change }, NOW)[field]).toBe(message);
  });
});

describe('document form', () => {
  test('needs kind, name and expiry; bike is optional', () => {
    expect(validateDocument(blankDocument())).toEqual({
      kind: 'Choose what kind of document it is',
      title: 'Give it a name, e.g. Insurance',
      expiresOn: 'Enter the date it expires',
    });
    const v = { kind: 'license', title: ' Riding license ', bike: '', expiresOn: '2027-06-30' };
    expect(validateDocument(v)).toEqual({});
    expect(toDocumentBody(v)).toEqual({ kind: 'license', title: 'Riding license', expiresOn: '2027-06-30', bike: null });
    expect(toDocumentBody({ ...v, bike: 'abc' }).bike).toBe('abc');
  });
});
