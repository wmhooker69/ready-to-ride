import { ApiError } from './api.js';

// Turns the reply from GET /api/recalls/:bikeId into
//   { count, recalls: [{ key, component, summary, remedy, doNotRide }] }
//
// The server (server/routes/recalls.js) replies
//   { vehicle, count, results: [{ campaignNumber, component, summary, consequence, remedy, reportDate }] }.
// NHTSA's own spelling ({ Count, results: [{ Component, Summary, Remedy,
// NHTSACampaignNumber }] }) is accepted too.
//
// A reply that can't be read throws an ApiError with a friendly sentence,
// like every other failure, so the screen never shows raw data.

const UNREADABLE = "We got an answer about recalls that we couldn't read. Please try again.";
const NOT_GIVEN = 'Not provided.';

// The first of these keys that holds a non-empty string, trimmed.
function text(record, ...keys) {
  for (const key of keys) {
    const value = record?.[key];
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
  }
  return null;
}

export function normalizeRecalls(data) {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new ApiError(UNREADABLE, 200);
  }

  const list = data.results ?? data.recalls ?? [];
  if (!Array.isArray(list)) throw new ApiError(UNREADABLE, 200);

  const rawCount = data.count ?? data.Count;
  const count = typeof rawCount === 'number' && Number.isFinite(rawCount) ? rawCount : list.length;

  // The server says there are recalls but sent none of them.
  if (count > 0 && list.length === 0) throw new ApiError(UNREADABLE, 200);

  const recalls = list.map((record, index) => ({
    // NHTSA campaign numbers are unique; fall back to the position.
    key: text(record, 'campaignNumber', 'NHTSACampaignNumber') ?? `recall-${index}`,
    campaignNumber: text(record, 'campaignNumber', 'NHTSACampaignNumber'),
    component: text(record, 'component', 'Component') ?? 'Component not listed',
    summary: text(record, 'summary', 'Summary') ?? NOT_GIVEN,
    remedy: text(record, 'remedy', 'Remedy') ?? NOT_GIVEN,
    doNotRide: record?.doNotRide === true || record?.parkIt === true,
  }));

  return { count: recalls.length, recalls };
}
