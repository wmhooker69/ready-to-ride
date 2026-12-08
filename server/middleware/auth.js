import 'dotenv/config';
import jwt from 'jsonwebtoken';

// Protects a route: only requests with a valid login token get through.
// Expects the header   Authorization: Bearer <token>   where <token> comes
// from POST /login. On success the token's contents (sub, email, role) are
// put on req.user for the route to use.
export function requireAuth(req, res, next) {
  const header = req.get('Authorization');

  if (!header) {
    return res.status(401).json({ error: 'You need to log in first. Send your token in the Authorization header as "Bearer <token>".' });
  }

  // "Bearer" followed by one space and the token, nothing else.
  const match = header.match(/^Bearer (\S+)$/i);
  if (!match) {
    return res.status(401).json({ error: 'The Authorization header must look like "Bearer <token>".' });
  }

  // Without a secret no token can be checked: that is a server setup problem,
  // not the caller's fault, so it goes to the error handler as a 500.
  if (!process.env.JWT_SECRET) {
    return next(new Error('JWT_SECRET is not set'));
  }

  try {
    // Only accept the algorithm POST /login signs with (HS256), so a token
    // can't pick a different, weaker way of being checked.
    req.user = jwt.verify(match[1], process.env.JWT_SECRET, { algorithms: ['HS256'] });
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Your login has expired. Please log in again.' });
    }
    return res.status(401).json({ error: 'Your login token is not valid. Please log in again.' });
  }
}
