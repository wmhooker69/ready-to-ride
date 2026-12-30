import { rateLimit } from 'express-rate-limit';

// Slows down password guessing and mass signups. Each IP address gets 5
// requests per minute on a route; the 6th and later get 429 until the minute
// is up. Counts are kept in memory, so restarting the server clears them.
function limiter(action, { limit = 5, minutes = 1, keyGenerator } = {}) {
  const per = minutes === 1 ? 'per minute' : `every ${minutes} minutes`;
  const wait = minutes === 1 ? 'a minute' : `${minutes} minutes`;
  return rateLimit({
    windowMs: minutes * 60 * 1000,
    limit,
    ...(keyGenerator && { keyGenerator }), // otherwise by IP address
    // Send the standard RateLimit headers so clients can see how many tries
    // are left and when they reset; skip the older X-RateLimit-* ones.
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    // Rate limiting is off during Jest runs so tests can log in freely.
    skip: () => process.env.NODE_ENV === 'test',
    handler: (req, res) => {
      res.status(429).json({
        message: `Too many ${action} attempts. You can try ${limit} times ${per}; please wait ${wait} and try again.`,
      });
    },
  });
}

export const loginLimiter = limiter('login');
export const signupLimiter = limiter('signup');
// Texting codes costs money and could be used to pester a phone, so fewer.
export const resetCodeLimiter = limiter('reset code', { limit: 3, minutes: 15 });
export const resetEmailLimiter = limiter('reset email', { limit: 3, minutes: 15 });
export const resetLimiter = limiter('password reset', { limit: 10, minutes: 15 });
// Each question costs money. Counted per rider, not per IP address, so riders
// sharing one connection don't use up each other's. Goes after requireAuth.
export const askLimiter = limiter('question', { limit: 10, keyGenerator: (req) => req.userId });
