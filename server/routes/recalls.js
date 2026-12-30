import express from 'express';
import { param } from 'express-validator';
import Bike from '../models/Bike.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { HttpError } from '../utils/httpError.js';
import { recallLookups } from '../data/vehicles.js';

// Recall routes. Mounted at /api/recalls in app.js:
//   GET /api/recalls/:bikeId
//
// Looks up safety recalls for one of the rider's bikes in NHTSA's free recall
// database (no API key needed), by the bike's make, model and year. The bike
// is loaded with owner: req.userId, so a rider can only check their own bikes:
// someone else's bike gets the same 404 as one that doesn't exist.
//
// Reply: { vehicle: { make, model, year }, count,
//          results: [{ campaignNumber, component, summary, consequence, remedy, reportDate, doNotRide }] }
const router = express.Router();
router.use(requireAuth);

export const NHTSA_URL = 'https://api.nhtsa.gov/recalls/recallsByVehicle';
const TIMEOUT_MS = 8000;

export const UNAVAILABLE_MESSAGE = 'The recall service (NHTSA) is unavailable right now. Please try again later.';
export const TIMEOUT_MESSAGE = 'The recall service (NHTSA) took too long to answer. Please try again.';

// Recalls change rarely, so a lookup is reused for 12 hours. That keeps the
// app fast and avoids asking NHTSA the same question again and again. Kept in
// memory, so it empties when the server restarts.
const CACHE_MAX_AGE_MS = 12 * 60 * 60 * 1000;
const CACHE_MAX_ENTRIES = 500;
const cache = new Map(); // "polaris|slingshot r|2022" -> { reply, savedAt }

// For tests: start each one with an empty cache.
export function clearRecallCache() {
  cache.clear();
}

function remember(key, reply) {
  cache.delete(key); // re-insert so it counts as newest
  cache.set(key, { reply, savedAt: Date.now() });
  if (cache.size > CACHE_MAX_ENTRIES) cache.delete(cache.keys().next().value); // oldest first
}

// NHTSA text often has double spaces and stray line breaks.
const clean = (value) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');

// NHTSA dates are "15/11/2018" (day/month/year); send ISO "2018-11-15".
function isoDate(value) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(clean(value));
  return match ? `${match[3]}-${match[2]}-${match[1]}` : null;
}

function toRecall(record) {
  return {
    campaignNumber: clean(record.NHTSACampaignNumber),
    component: clean(record.Component),
    summary: clean(record.Summary),
    consequence: clean(record.Consequence),
    remedy: clean(record.Remedy),
    reportDate: isoDate(record.ReportReceivedDate),
    doNotRide: record.parkIt === true, // NHTSA: don't use it until it's repaired
  };
}

// The same recall can come back under two names; keep the first. "Do not ride"
// recalls go first, then the newest.
function onePerCampaign(recalls) {
  const seen = new Set();
  return recalls
    .filter(({ campaignNumber: id }) => !id || (!seen.has(id) && seen.add(id)))
    .sort((a, b) => b.doNotRide - a.doNotRide || (b.reportDate ?? '').localeCompare(a.reportDate ?? ''));
}

// Asks NHTSA. Returns the list of recalls, or throws an HttpError with a
// friendly message (502 for their failure, 504 for a timeout).
async function fetchRecalls({ make, model, year }) {
  const params = new URLSearchParams({ make, model, modelYear: String(year) });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const upstream = await fetch(`${NHTSA_URL}?${params}`, { signal: controller.signal });
    const data = await upstream.json().catch(() => null);
    const list = data?.results;

    // NHTSA answers "no recalls" with HTTP 400 and a normal body
    // ({ Count: 0, results: [] }), so a 400 with an empty list is a real answer.
    const noRecalls = upstream.status === 400 && Array.isArray(list) && list.length === 0;
    if (!upstream.ok && !noRecalls) {
      console.error(`NHTSA recalls responded ${upstream.status}`);
      throw new HttpError(502, UNAVAILABLE_MESSAGE);
    }
    if (!Array.isArray(list) || !list.every((r) => r !== null && typeof r === 'object')) {
      console.error('NHTSA recalls sent a response without a results list');
      throw new HttpError(502, UNAVAILABLE_MESSAGE);
    }
    return list.map(toRecall);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (error.name === 'AbortError') {
      console.error(`NHTSA recalls did not answer within ${TIMEOUT_MS / 1000} seconds`);
      throw new HttpError(504, TIMEOUT_MESSAGE);
    }
    // No connection (DNS, network), or a body that wasn't JSON.
    console.error('NHTSA recalls request failed:', error.message);
    throw new HttpError(502, UNAVAILABLE_MESSAGE);
  } finally {
    clearTimeout(timer);
  }
}

// GET /api/recalls/:bikeId
router.get(
  '/:bikeId',
  param('bikeId').isMongoId().withMessage('Bike id is not valid'), // 400, same as /api/bikes/:id
  validate,
  async (req, res) => {
    const bike = await Bike.findOne({ _id: req.params.bikeId, owner: req.userId }).lean();
    if (!bike) throw new HttpError(404, 'Bike not found');

    const vehicle = { make: bike.make, model: bike.model, year: bike.year };
    const key = [bike.make, bike.model, bike.year].map((part) => String(part).trim().toLowerCase()).join('|');

    const cached = cache.get(key);
    if (cached && Date.now() - cached.savedAt <= CACHE_MAX_AGE_MS) {
      return res.json({ vehicle, ...cached.reply });
    }

    // NHTSA lists many models under other names (Harley-Davidson uses codes
    // such as FLHXS), so every name it might use is asked for. If one of the
    // lookups fails, the whole check does: a short list would look complete.
    const lists = await Promise.all(
      recallLookups(bike.make, bike.model).map((names) => fetchRecalls({ ...names, year: bike.year })),
    );
    const results = onePerCampaign(lists.flat());
    const reply = { count: results.length, results };
    remember(key, reply);
    return res.json({ vehicle, ...reply });
  },
);

export default router;
