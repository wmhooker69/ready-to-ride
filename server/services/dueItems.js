import Bike from '../models/Bike.js';
import Document from '../models/Document.js';
import MaintenanceTask from '../models/MaintenanceTask.js';

// What needs attention for one rider:
//   - maintenance tasks that are overdue, or due within 30 days or 500 miles
//   - documents that have expired, or expire within 30 days
//
// Every item gets a status:
//   expired  past its date (or, for a task, past its mileage)
//   urgent   7 days or less to go
//   soon     anything else inside the window (including "within 500 miles")
//
// A task is due at whichever comes first: lastDoneDate + intervalMonths, or
// lastDoneOdometer + intervalMiles measured against the bike's odometer.
// Dates are compared as calendar days in UTC, so the time of day never
// changes the answer.

export const SOON_DAYS = 30;
export const SOON_MILES = 500;
export const URGENT_DAYS = 7;

export const STATUSES = ['expired', 'urgent', 'soon']; // most serious first
const RANK = Object.fromEntries(STATUSES.map((s, i) => [s, i]));

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_RULES = { soonDays: SOON_DAYS, soonMiles: SOON_MILES, urgentDays: URGENT_DAYS };

// Midnight UTC of the day `date` falls on.
const dayStart = (date) => {
  const d = new Date(date);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
};

// Whole calendar days from `from` to `to`: 0 is the same day, -1 yesterday.
export const daysBetween = (from, to) => Math.round((dayStart(to) - dayStart(from)) / DAY_MS);

// The same day `months` later. Jan 31 + 1 month is the last day of February,
// not March 3.
export function addMonths(date, months) {
  const d = new Date(dayStart(date));
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d.getUTCDate(), lastDay));
  return target;
}

const isoDay = (date) => new Date(dayStart(date)).toISOString().slice(0, 10);

const bikeName = (bike) => bike.nickname || `${bike.year} ${bike.make} ${bike.model}`;

// Status from days left (and miles left, for tasks), or null when it's not
// inside the window yet.
function statusFor({ daysLeft, milesLeft = null }, { soonDays, soonMiles, urgentDays }) {
  if (daysLeft < 0 || (milesLeft !== null && milesLeft <= 0)) return 'expired';
  if (daysLeft <= urgentDays) return 'urgent';
  if (daysLeft <= soonDays || (milesLeft !== null && milesLeft <= soonMiles)) return 'soon';
  return null;
}

// When a task falls due, whether or not that's soon. status is 'ok' when
// it isn't inside the window yet. Used for the schedule screens.
export function taskDue(task, bike, now = new Date(), rules = DEFAULT_RULES) {
  const dueDate = addMonths(task.lastDoneDate, task.intervalMonths);
  const dueOdometer = task.lastDoneOdometer + task.intervalMiles;
  const daysLeft = daysBetween(now, dueDate);
  const milesLeft = dueOdometer - (bike?.odometer ?? 0);
  return {
    dueDate: isoDay(dueDate),
    dueOdometer,
    daysLeft,
    milesLeft,
    status: statusFor({ daysLeft, milesLeft }, rules) ?? 'ok',
  };
}

// The same for a document: days until it expires, and its status.
export function documentDue(doc, now = new Date(), rules = DEFAULT_RULES) {
  const daysLeft = daysBetween(now, doc.expiresOn);
  return { dueDate: isoDay(doc.expiresOn), daysLeft, status: statusFor({ daysLeft }, rules) ?? 'ok' };
}

// One task, as a due item, or null when it isn't due yet.
export function taskDueItem(task, bike, now, rules) {
  const due = taskDue(task, bike, now, rules);
  if (due.status === 'ok') return null;
  return {
    kind: 'task',
    id: String(task._id),
    title: task.title,
    bike: { id: String(bike._id), name: bikeName(bike) },
    status: due.status,
    dueDate: due.dueDate,
    daysLeft: due.daysLeft,
    dueOdometer: due.dueOdometer,
    milesLeft: due.milesLeft,
    link: '/maintenance',
  };
}

// One document, as a due item, or null when it isn't expiring yet.
export function documentDueItem(doc, bike, now, rules) {
  const due = documentDue(doc, now, rules);
  if (due.status === 'ok') return null;
  return {
    kind: 'document',
    id: String(doc._id),
    title: doc.title,
    documentKind: doc.kind,
    bike: bike ? { id: String(bike._id), name: bikeName(bike) } : null,
    status: due.status,
    dueDate: due.dueDate,
    daysLeft: due.daysLeft,
    link: `/documents/${doc._id}`,
  };
}

// Most serious first; then the soonest; then by title so the order is stable.
function compare(a, b) {
  return RANK[a.status] - RANK[b.status] || a.daysLeft - b.daysLeft || a.title.localeCompare(b.title);
}

/**
 * Everything due for one user, most serious first.
 *
 * Options (for tests and for jobs that use a different window, such as the
 * monthly summary's 45 days):
 *   now         the date to measure from (default: now)
 *   soonDays    days ahead that count as "soon" (default 30)
 *   soonMiles   miles ahead that count as "soon", tasks only (default 500)
 *   urgentDays  days ahead that count as "urgent" (default 7)
 *
 * Returns { tasks, documents, items }: items is both lists merged and sorted.
 * Only the user's own bikes, tasks and documents are read. A task whose bike
 * has been deleted is skipped, since there's no odometer to measure it by.
 */
export async function dueItems(userId, {
  now = new Date(),
  soonDays = SOON_DAYS,
  soonMiles = SOON_MILES,
  urgentDays = URGENT_DAYS,
} = {}) {
  const rules = { soonDays, soonMiles, urgentDays };

  const [bikes, tasks, documents] = await Promise.all([
    Bike.find({ owner: userId }).lean(),
    MaintenanceTask.find({ owner: userId }).lean(),
    Document.find({ owner: userId }).lean(),
  ]);
  const bikesById = new Map(bikes.map((b) => [String(b._id), b]));

  const dueTasks = tasks
    .map((task) => {
      const bike = bikesById.get(String(task.bike));
      return bike ? taskDueItem(task, bike, now, rules) : null;
    })
    .filter(Boolean)
    .sort(compare);

  const dueDocuments = documents
    .map((doc) => documentDueItem(doc, doc.bike ? bikesById.get(String(doc.bike)) ?? null : null, now, rules))
    .filter(Boolean)
    .sort(compare);

  return {
    tasks: dueTasks,
    documents: dueDocuments,
    items: [...dueTasks, ...dueDocuments].sort(compare),
  };
}
