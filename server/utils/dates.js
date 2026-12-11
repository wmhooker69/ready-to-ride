// Calendar days as "YYYY-MM-DD", the way the app sends and receives dates.

export const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// "2026-12-11" -> a Date at midnight UTC, or null if it isn't a real day
// (2026-02-30 is refused, not rolled into March).
export function parseDay(text) {
  if (typeof text !== 'string' || !DAY_PATTERN.test(text)) return null;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text) ? date : null;
}

// A Date -> "YYYY-MM-DD" (UTC).
export const isoDay = (date) => new Date(date).toISOString().slice(0, 10);

// Latest day a "done on" date may be: tomorrow in UTC, so a rider whose
// "today" is already tomorrow in UTC (or still yesterday) is never refused.
export const latestDay = () => new Date(Date.now() + 24 * 60 * 60 * 1000);
