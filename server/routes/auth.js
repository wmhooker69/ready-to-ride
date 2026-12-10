import 'dotenv/config';
import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { body, matchedData } from 'express-validator';
import User, { BCRYPT_ROUNDS, DISPLAY_NAME_MAX } from '../models/User.js';
import { loginLimiter, signupLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { HttpError } from '../utils/httpError.js';

// Account routes. Mounted at /api/auth in app.js:
//   POST /api/auth/signup   POST /api/auth/login
// Both answer { token, user }. Send the token on later requests as
//   Authorization: Bearer <token>
const router = express.Router();

// How long a login lasts before the rider has to log in again.
export const TOKEN_LIFETIME = '7d';

// ---- Validation rules (express-validator) ---------------------------------
// Each rule stops at its first failure (.bail()), so the caller gets one
// clear message per field. middleware/validate.js turns the first failure
// into 400 { message }.

// Email: required, text (this also blocks query tricks such as
// { "$ne": "" }), a real email address; stored trimmed and lowercase.
const emailRule = () =>
  body('email')
    .exists({ values: 'falsy' }).withMessage('Email is required').bail()
    .isString().withMessage('Email must be text').bail()
    .trim()
    .isEmail().withMessage('Email must be a valid email address, for example ada@example.com').bail()
    .toLowerCase();

// Password at signup: 8+ characters, and at most 72 bytes because bcrypt
// ignores anything past that, which would let a different password match.
// Never trimmed: spaces are part of a password.
const newPasswordRule = () =>
  body('password')
    .exists({ values: 'falsy' }).withMessage('Password is required').bail()
    .isString().withMessage('Password must be text, in quotes').bail()
    .isLength({ min: 8 }).withMessage((value) => `Password must be at least 8 characters long (yours has ${value.length}).`).bail()
    .custom((value) => Buffer.byteLength(value, 'utf8') <= 72).withMessage('Password must be 72 characters or fewer');

// Password at login: just has to be there and be text. The length rules
// aren't repeated, so login errors never hint at what a password looks like.
const loginPasswordRule = () =>
  body('password')
    .exists({ values: 'falsy' }).withMessage('Password is required').bail()
    .isString().withMessage('Password must be text, in quotes');

const displayNameRule = () =>
  body('displayName')
    .exists({ values: 'null' }).withMessage('Display name is required').bail()
    .isString().withMessage('Display name must be text').bail()
    .trim()
    .notEmpty().withMessage('Display name cannot be blank').bail()
    .isLength({ max: DISPLAY_NAME_MAX }).withMessage(`Display name must be ${DISPLAY_NAME_MAX} characters or fewer`);

// ---- Helpers ---------------------------------------------------------------

// A login token for this user, signed with JWT_SECRET, valid for 7 days.
// The user's id goes in the standard "sub" (subject) claim, which the auth
// middleware reads back into req.userId.
function signToken(user) {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not set');
  return jwt.sign(
    { email: user.email, role: user.role },
    process.env.JWT_SECRET,
    { subject: user._id.toString(), expiresIn: TOKEN_LIFETIME, algorithm: 'HS256' }
  );
}

// The user as the API shows it. Built by hand, so the password hash can
// never slip out.
const publicUser = (user) => ({
  id: user._id,
  email: user.email,
  displayName: user.displayName,
  role: user.role,
});

// ---- Routes ----------------------------------------------------------------

// POST /api/auth/signup   Body: { email, password, displayName }
// Only those three fields are read; anything else (role, _id, ...) is
// ignored, so nobody can sign up as an admin.
router.post(
  '/signup',
  signupLimiter,
  emailRule(), newPasswordRule(), displayNameRule(),
  validate,
  async (req, res) => {
    // The checked, trimmed and lowercased values, not the raw body.
    const { email, password, displayName } = matchedData(req);

    if (await User.exists({ email })) {
      throw new HttpError(409, 'Email already registered.');
    }

    // Only the bcrypt hash (cost 12) is stored, never the password itself.
    // Two signups racing past the check above are stopped by the unique
    // email index; the error handler turns that into the same 409.
    const passwordHash = await User.hashPassword(password);
    const user = await User.create({ email, passwordHash, displayName });

    res.status(201).json({ token: signToken(user), user: publicUser(user) });
  }
);

// One message for both "no such email" and "wrong password", so a caller
// can't use this route to find out which emails have accounts.
const INVALID_LOGIN = 'Invalid email or password.';

// A real bcrypt hash (same cost as real ones) of a random value. When no
// user matches, we still run bcrypt.compare against it, so a wrong email
// takes as long as a wrong password and the timing gives nothing away.
const DUMMY_HASH = bcrypt.hashSync('no-user-has-this-password', BCRYPT_ROUNDS);

// POST /api/auth/login   Body: { email, password }
router.post(
  '/login',
  loginLimiter,
  emailRule(), loginPasswordRule(),
  validate,
  async (req, res) => {
    const { email, password } = matchedData(req);
    const user = await User.findOne({ email });

    if (!user) {
      await bcrypt.compare(password, DUMMY_HASH);
      throw new HttpError(401, INVALID_LOGIN);
    }
    if (!(await user.checkPassword(password))) {
      throw new HttpError(401, INVALID_LOGIN);
    }

    res.json({ token: signToken(user), user: publicUser(user) });
  }
);

export default router;
