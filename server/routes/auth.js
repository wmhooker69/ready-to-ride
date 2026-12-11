import 'dotenv/config';
import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { body, matchedData } from 'express-validator';
import User, { BCRYPT_ROUNDS, DISPLAY_NAME_MAX } from '../models/User.js';
import crypto from 'node:crypto';
import { loginLimiter, resetCodeLimiter, resetEmailLimiter, resetLimiter, signupLimiter } from '../middleware/rateLimit.js';
import { isEmailConfigured, sendEmail } from '../services/mailer.js';
import { buildResetEmail } from '../emails/passwordReset.js';
import { PHONE_TAKEN } from '../middleware/errorHandler.js';
import { checkCode, isSmsConfigured, sendCode } from '../services/sms.js';
import { normalizePhone, PHONE_MESSAGE } from '../utils/phone.js';
import { validate } from '../middleware/validate.js';
import { HttpError } from '../utils/httpError.js';

// Account routes. Mounted at /api/auth in app.js:
//   POST /api/auth/signup   POST /api/auth/login
//   GET  /api/auth/reset-options     which reset ways this server offers
//   POST /api/auth/forgot-password-email   POST /api/auth/reset-password-email
//   POST /api/auth/forgot-password   POST /api/auth/reset-password  (by text)
// signup, login and both reset-password routes answer { token, user }. Send the token on later requests as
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

// Phone: optional at signup (it's how a forgotten password gets reset), or
// required (reset routes). Stored as E.164, e.g. +19105551234.
const phoneRule = ({ optional = false } = {}) => {
  let rule = body('phone');
  if (optional) rule = rule.optional({ values: 'falsy' });
  else rule = rule.exists({ values: 'falsy' }).withMessage('Enter the mobile number on your account').bail();
  return rule
    .isString().withMessage(PHONE_MESSAGE).bail()
    .custom((value) => normalizePhone(value) !== null).withMessage(PHONE_MESSAGE).bail()
    .customSanitizer(normalizePhone);
};

// The code texted to the rider: 4 to 10 digits (Twilio sends 6).
const codeRule = () =>
  body('code')
    .exists({ values: 'falsy' }).withMessage('Enter the code we texted you').bail()
    .isString().withMessage('The code must be text, in quotes').bail()
    .trim()
    .matches(/^\d{4,10}$/).withMessage('The code is the 6 digits in the text message');

// ---- Helpers ---------------------------------------------------------------

// A login token for this user, signed with JWT_SECRET, valid for 7 days.
// The user's id goes in the standard "sub" (subject) claim, which the auth
// middleware reads back into req.userId.
function signToken(user) {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not set');
  return jwt.sign(
    // v: the password version (see middleware/auth.js); a reset ends older logins.
    { email: user.email, role: user.role, v: user.tokenVersion ?? 0 },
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

// POST /api/auth/signup   Body: { email, password, displayName, phone? }
// Only those fields are read; anything else (role, _id, ...) is
// ignored, so nobody can sign up as an admin.
router.post(
  '/signup',
  signupLimiter,
  emailRule(), newPasswordRule(), displayNameRule(), phoneRule({ optional: true }),
  validate,
  async (req, res) => {
    // The checked, trimmed and lowercased values, not the raw body.
    const { email, password, displayName, phone } = matchedData(req);

    if (await User.exists({ email })) {
      throw new HttpError(409, 'Email already registered.');
    }
    if (phone && (await User.exists({ phone }))) {
      throw new HttpError(409, PHONE_TAKEN);
    }

    // Only the bcrypt hash (cost 12) is stored, never the password itself.
    // Two signups racing past the check above are stopped by the unique
    // email index; the error handler turns that into the same 409.
    const passwordHash = await User.hashPassword(password);
    const user = await User.create({ email, passwordHash, displayName, ...(phone ? { phone } : {}) });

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

// Which ways of resetting a forgotten password are set up here, so the page
// only offers ones that work: { email: true|false, sms: true|false }.
router.get('/reset-options', (req, res) => {
  res.json({ email: isEmailConfigured(), sms: isSmsConfigured() });
});

// ---- Forgotten password: reset by an emailed link (the simple way) ----------
//
// 1. POST /api/auth/forgot-password-email  { email }
//    If an account has that email, it gets a link to
//    <CLIENT_URL>/reset-password?token=<random>. The same reply comes back,
//    just as fast, whether or not there's an account.
// 2. POST /api/auth/reset-password-email   { token, password }
//    Sets the new password, ends every other login, and logs this device in.
// The link works once, for 30 minutes. Only a hash of its token is stored.

export const RESET_LINK_MINUTES = 30;
const EMAIL_RESET_OFF = 'Resetting a password by email isn\'t set up on this server yet.';
const LINK_SENT = 'If that email has a RideReady account, we\'ve sent it a link to reset the password. It works for 30 minutes.';
const BAD_LINK = 'This reset link has expired or was already used. Ask for a new one.';
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

router.post(
  '/forgot-password-email',
  (req, res, next) => next(isEmailConfigured() ? undefined : new HttpError(503, EMAIL_RESET_OFF)),
  resetEmailLimiter,
  emailRule(),
  validate,
  async (req, res) => {
    const { email } = matchedData(req);
    const user = await User.findOne({ email });
    if (user) {
      const token = crypto.randomBytes(32).toString('base64url');
      user.resetTokenHash = hashToken(token);
      user.resetTokenExpires = new Date(Date.now() + RESET_LINK_MINUTES * 60 * 1000);
      await user.save();
      const base = (process.env.CLIENT_URL || 'http://localhost:5173').split(',')[0].trim().replace(/\/+$/, '');
      const message = buildResetEmail({
        displayName: user.displayName,
        link: `${base}/reset-password?token=${token}`,
        minutes: RESET_LINK_MINUTES,
      });
      // Not awaited, so the reply time doesn't show whether the email exists.
      sendEmail({ to: user.email, ...message }).catch((error) => console.error('Reset email not sent:', error.message));
    }
    res.json({ message: LINK_SENT });
  }
);

router.post(
  '/reset-password-email',
  resetLimiter,
  body('token').isString().withMessage(BAD_LINK).bail().isLength({ min: 20, max: 200 }).withMessage(BAD_LINK),
  newPasswordRule(),
  validate,
  async (req, res) => {
    const { token, password } = matchedData(req);
    const user = await User.findOne({ resetTokenHash: hashToken(token), resetTokenExpires: { $gt: new Date() } });
    if (!user) throw new HttpError(400, BAD_LINK);
    user.passwordHash = await User.hashPassword(password);
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    user.resetTokenHash = undefined;
    user.resetTokenExpires = undefined;
    await user.save();
    res.json({ token: signToken(user), user: publicUser(user) });
  }
);

// ---- Forgotten password: reset by a code texted to the account's phone ------
//
// 1. POST /api/auth/forgot-password  { phone }
//    If an account has that number, Twilio texts it a 6-digit code. The
//    reply is the same either way, so this can't be used to find out which
//    numbers have accounts.
// 2. POST /api/auth/reset-password   { phone, code, password }
//    With the right code, sets the new password, logs out every other
//    device (tokenVersion + 1), and logs this one in: { token, user }.
// Knowing a phone number isn't enough: only whoever has the phone gets the
// code. Codes expire in 10 minutes and allow 5 tries (Twilio's rules).

const RESET_OFF = 'Resetting a password by text isn\'t set up on this server yet.';
const CODE_SENT = 'If that number is on a RideReady account, we\'ve texted it a 6-digit code. It works for 10 minutes.';
const BAD_CODE = 'That code isn\'t right, or it has expired. Check the text, or ask for a new code.';

function requireSms(req, res, next) {
  if (!isSmsConfigured()) return next(new HttpError(503, RESET_OFF));
  next();
}

router.post(
  '/forgot-password',
  requireSms,
  resetCodeLimiter,
  phoneRule(),
  validate,
  async (req, res) => {
    const { phone } = matchedData(req);
    const user = await User.findOne({ phone }).select('_id').lean();
    if (user) {
      // Not awaited: replying just as fast whether or not the number has an
      // account means the timing can't give it away either. A failure is
      // logged, not shown, for the same reason.
      sendCode(phone).catch((error) => console.error('Reset code not sent:', error.message));
    }
    res.json({ message: CODE_SENT });
  }
);

router.post(
  '/reset-password',
  requireSms,
  resetLimiter,
  phoneRule(), codeRule(), newPasswordRule(),
  validate,
  async (req, res) => {
    const { phone, code, password } = matchedData(req);
    const user = await User.findOne({ phone });
    // No account: same answer as a wrong code, without asking Twilio.
    if (!user || !(await checkCode(phone, code))) {
      throw new HttpError(400, BAD_CODE);
    }
    user.passwordHash = await User.hashPassword(password);
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    await user.save();
    res.json({ token: signToken(user), user: publicUser(user) });
  }
);

export { signToken, publicUser };
export default router;
