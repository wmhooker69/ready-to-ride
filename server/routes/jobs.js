import crypto from 'node:crypto';
import express from 'express';
import { HttpError } from '../utils/httpError.js';
import { parseDay } from '../utils/dates.js';
import { runMonthlySummaries } from '../services/monthlySummary.js';
import { runSeasonal } from '../services/seasonal.js';
import { clientBase as firstClientOrigin } from '../config/clientOrigins.js';

// Scheduled jobs, run by a scheduler (e.g. a Render cron job), not by riders.
// Mounted at /api/jobs in app.js:
//   POST /api/jobs/monthly   header x-job-secret: <JOB_SECRET>
//
// Does two things:
//   - the monthly summary notification for every rider with something due
//   - on October 1 and March 1, the seasonal emails (services/seasonal.js)
//
// Options, in the query string, for testing:
//   ?date=2026-10-01   run as if it were that day (UTC)
//   ?dryRun=true       save and send nothing; reply with what would happen
//
// The reply is only counts, never anything about users:
//   { created, seasonal: null | { campaign, emailed, alreadySent, failed, emailConfigured, reasons? } }
//   reasons (only when something failed) counts why, e.g. { "Email service answered 403": 1 }
//   dry run: { dryRun: true, date, monthly: { wouldCreate },
//              seasonal: null | { campaign, wouldEmail, alreadySent, emailConfigured } }
const router = express.Router();

// Same length hashes, compared in constant time, so the reply time doesn't
// reveal how much of a guessed secret was right.
function sameSecret(given, expected) {
  const hash = (text) => crypto.createHash('sha256').update(String(text)).digest();
  return crypto.timingSafeEqual(hash(given), hash(expected));
}

function requireJobSecret(req, res, next) {
  const expected = process.env.JOB_SECRET;
  if (!expected) {
    // Not set up on this server: refuse rather than run unprotected.
    return next(new HttpError(503, 'Scheduled jobs are turned off on this server.'));
  }
  const given = req.get('x-job-secret');
  if (!given || !sameSecret(given, expected)) {
    return next(new HttpError(401, 'Not allowed.'));
  }
  next();
}

// The run's options from the query string; a 400 for anything unclear.
function readOptions(query) {
  let dryRun = false;
  if (query.dryRun !== undefined) {
    if (query.dryRun !== 'true' && query.dryRun !== 'false') throw new HttpError(400, 'dryRun must be true or false');
    dryRun = query.dryRun === 'true';
  }
  let now = new Date();
  if (query.date !== undefined) {
    const day = parseDay(query.date);
    if (!day) throw new HttpError(400, 'date must be a real day written as YYYY-MM-DD, for example 2026-10-01');
    now = new Date(day.getTime() + 12 * 60 * 60 * 1000); // midday UTC on that day
  }
  return { dryRun, now };
}

// Where links in emails point. PUBLIC_API_URL wins; otherwise this server's
// own address as the request reached it (https behind Render's proxy).
function apiBase(req) {
  if (process.env.PUBLIC_API_URL) return process.env.PUBLIC_API_URL;
  const proto = (req.get('x-forwarded-proto') || req.protocol).split(',')[0].trim();
  return `${proto}://${req.get('host')}`;
}

router.post('/monthly', requireJobSecret, async (req, res) => {
  const { dryRun, now } = readOptions(req.query);
  const clientBase = firstClientOrigin();

  const monthly = await runMonthlySummaries({ now, dryRun });
  const seasonal = await runSeasonal({ now, dryRun, apiBase: apiBase(req), clientBase });

  if (dryRun) {
    return res.json({
      dryRun: true,
      date: now.toISOString().slice(0, 10),
      monthly: { wouldCreate: monthly.created },
      seasonal,
    });
  }

  const failed = monthly.failed + (seasonal?.failed ?? 0);
  if (failed > 0) {
    // Safe to run again: anything already made or sent is skipped.
    return res.status(500).json({
      message: `${failed} could not be created or sent. Running the job again is safe.`,
      created: monthly.created,
      seasonal,
    });
  }
  res.json({ created: monthly.created, seasonal });
});

export default router;
