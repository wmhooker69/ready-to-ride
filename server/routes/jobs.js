import crypto from 'node:crypto';
import express from 'express';
import { HttpError } from '../utils/httpError.js';
import { runMonthlySummaries } from '../services/monthlySummary.js';

// Scheduled jobs, run by a scheduler (e.g. a Render cron job), not by riders.
// Mounted at /api/jobs in app.js:
//   POST /api/jobs/monthly   header x-job-secret: <JOB_SECRET>
//
// The reply is only a count, { created }, never anything about users.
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

router.post('/monthly', requireJobSecret, async (req, res) => {
  const { created, failed } = await runMonthlySummaries();
  if (failed > 0) {
    // Safe to run again: summaries already made this month are skipped.
    return res.status(500).json({
      message: `${failed} summaries could not be created. Running the job again is safe.`,
      created,
    });
  }
  res.json({ created });
});

export default router;
