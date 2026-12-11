import Document from '../models/Document.js';
import MaintenanceTask from '../models/MaintenanceTask.js';
import Notification from '../models/Notification.js';
import User from '../models/User.js';
import { dueItems } from './dueItems.js';

// The monthly summary: one notification per rider who has something to deal
// with, in two sections:
//   Expired or overdue                    (level danger)
//   Due before next month: expires or is due within 45 days, or within 500
//   miles                                 (level warning)
// Riders with nothing in either section get nothing (no "all clear" spam).
//
// dedupeKey is monthly-<userId>-<YYYY-MM>, unique per user, so running the
// job twice in a month never sends a second summary.

export const MONTHLY_DAYS = 45;
export const MONTHLY_MILES = 500;

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

// "2026-12" for the month `now` falls in (UTC).
export const monthKey = (now) =>
  `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;

export const dedupeKeyFor = (userId, now) => `monthly-${userId}-${monthKey(now)}`;

const longDate = (iso) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const miles = (n) => `${n.toLocaleString('en-US')} mi`;
const days = (n) => (n === 1 ? '1 day' : `${n} days`);

// One line of the summary, e.g. "Oil change (Big Red): overdue by 120 mi".
export function describe(item) {
  const name = item.bike ? `${item.title} (${item.bike.name})` : item.title;
  if (item.kind === 'document') {
    if (item.daysLeft < 0) return `${name}: expired ${longDate(item.dueDate)}`;
    if (item.daysLeft === 0) return `${name}: expires today`;
    return `${name}: expires ${longDate(item.dueDate)}, in ${days(item.daysLeft)}`;
  }
  if (item.milesLeft <= 0) return `${name}: overdue by ${miles(-item.milesLeft)}`;
  if (item.daysLeft < 0) return `${name}: overdue since ${longDate(item.dueDate)}`;
  if (item.daysLeft === 0) return `${name}: due today`;
  return `${name}: due ${longDate(item.dueDate)} or in ${miles(item.milesLeft)}, whichever comes first`;
}

// The notification for one rider, or null when there's nothing to say.
export function buildSummary(items, now) {
  const overdue = items.filter((i) => i.status === 'expired');
  const upcoming = items.filter((i) => i.status !== 'expired');
  if (overdue.length === 0 && upcoming.length === 0) return null;

  const sections = [];
  if (overdue.length) sections.push(['Expired or overdue', ...overdue.map((i) => `- ${describe(i)}`)].join('\n'));
  if (upcoming.length) sections.push(['Due before next month', ...upcoming.map((i) => `- ${describe(i)}`)].join('\n'));

  return {
    title: `Your ${MONTH_NAMES[now.getUTCMonth()]} ${now.getUTCFullYear()} summary`,
    body: sections.join('\n\n'),
    type: 'monthly',
    level: overdue.length ? 'danger' : 'warning',
    link: '/maintenance',
  };
}

// Saves one rider's summary unless this month's already exists. Returns true
// if a new one was created.
async function saveSummary(userId, summary, now) {
  const dedupeKey = dedupeKeyFor(userId, now);
  try {
    const result = await Notification.updateOne(
      { user: userId, dedupeKey },
      { $setOnInsert: { ...summary, user: userId, dedupeKey, readAt: null } },
      { upsert: true, runValidators: true },
    );
    return result.upsertedCount === 1;
  } catch (error) {
    // Two runs at the same moment: the unique index lets only one insert win.
    if (error?.code === 11000) return false;
    throw error;
  }
}

/**
 * Runs the monthly summary for every rider with tasks or documents.
 * Returns counts only: { created, failed }. With dryRun, nothing is saved
 * and `created` is how many would be.
 */
export async function runMonthlySummaries({ now = new Date(), dryRun = false } = {}) {
  const [taskOwners, documentOwners] = await Promise.all([
    MaintenanceTask.distinct('owner'),
    Document.distinct('owner'),
  ]);
  const ownerIds = [...new Set([...taskOwners, ...documentOwners].map(String))];
  // Only accounts that still exist.
  const users = await User.find({ _id: { $in: ownerIds } }).select('_id').lean();

  let created = 0;
  let failed = 0;
  for (const { _id: userId } of users) {
    try {
      const { items } = await dueItems(userId, { now, soonDays: MONTHLY_DAYS, soonMiles: MONTHLY_MILES });
      const summary = buildSummary(items, now);
      if (!summary) continue;
      if (dryRun) {
        if (!(await Notification.exists({ user: userId, dedupeKey: dedupeKeyFor(userId, now) }))) created += 1;
      } else if (await saveSummary(userId, summary, now)) {
        created += 1;
      }
    } catch (error) {
      failed += 1;
      console.error('Monthly summary failed for one user:', error.message);
    }
  }
  return { created, failed };
}
