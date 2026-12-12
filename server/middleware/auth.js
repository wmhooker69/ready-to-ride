import 'dotenv/config';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import User from '../models/User.js';
import { HttpError } from '../utils/httpError.js';

// Protects a route: only requests with a valid login token get through.
// Expects the header   Authorization: Bearer <token>   where <token> comes
// from POST /api/auth/login or /api/auth/signup. On success the logged-in
// user's id is put on req.userId for the route to use. Every failure goes
// to the central error handler as a 401 { message }.
export async function requireAuth(req, res, next) {
  const header = req.get('Authorization');

  if (!header) {
    return next(new HttpError(401, 'You need to log in first. Send your token in the Authorization header as "Bearer <token>".'));
  }

  // "Bearer" followed by one space and the token, nothing else.
  const match = header.match(/^Bearer (\S+)$/i);
  if (!match) {
    return next(new HttpError(401, 'The Authorization header must look like "Bearer <token>".'));
  }

  // Without a secret no token can be checked: that is a server setup problem,
  // not the caller's fault, so it becomes a 500.
  if (!process.env.JWT_SECRET) {
    return next(new Error('JWT_SECRET is not set'));
  }

  let payload;
  try {
    // Only accept the algorithm the auth routes sign with (HS256), so a token
    // can't pick a different, weaker way of being checked.
    payload = jwt.verify(match[1], process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return next(new HttpError(401, 'Your login has expired. Please log in again.'));
    }
    return next(new HttpError(401, 'Your login token is not valid. Please log in again.'));
  }

  // The auth routes put the user's id in the token's "sub" (subject) claim.
  if (typeof payload.sub !== 'string' || payload.sub === '') {
    return next(new HttpError(401, 'Your login token is not valid. Please log in again.'));
  }

  // The auth routes only ever put a database id in "sub".
  if (!mongoose.isValidObjectId(payload.sub)) {
    return next(new HttpError(401, 'Your login token is not valid. Please log in again.'));
  }

  let user;
  try {
    user = await User.findById(payload.sub).select('tokenVersion').lean();
  } catch (error) {
    return next(error);
  }
  // A deleted account's token stops working at once, so nothing can be
  // read or saved for an account that no longer exists.
  if (!user) {
    return next(new HttpError(401, 'This account no longer exists. Please sign up or log in again.'));
  }
  // A password change or reset bumps the user's tokenVersion, so a token made
  // before it (say, on a stolen phone) stops working. Tokens from before this
  // check existed have no "v" and count as version 0.
  if ((user.tokenVersion ?? 0) !== (payload.v ?? 0)) {
    return next(new HttpError(401, 'Your password was changed. Please log in again.'));
  }

  req.userId = payload.sub;
  next();
}
