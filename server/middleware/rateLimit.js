import { rateLimit } from 'express-rate-limit';

// Slows down password guessing and mass signups. Each IP address gets 5
// requests per minute on a route; the 6th and later get 429 until the minute
// is up. Counts are kept in memory, so restarting the server clears them.
function limiter(action) {
  return rateLimit({
    windowMs: 60 * 1000,
    limit: 5,
    // Send the standard RateLimit headers so clients can see how many tries
    // are left and when they reset; skip the older X-RateLimit-* ones.
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    // Rate limiting is off during Jest runs so tests can log in freely.
    skip: () => process.env.NODE_ENV === 'test',
    handler: (req, res) => {
      res.status(429).json({
        message: `Too many ${action} attempts. You can try 5 times per minute; please wait a minute and try again.`,
      });
    },
  });
}

export const loginLimiter = limiter('login');
export const signupLimiter = limiter('signup');
