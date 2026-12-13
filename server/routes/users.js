import express from 'express';
import { body, checkExact, param } from 'express-validator';
import User from '../models/User.js';
import Bike from '../models/Bike.js';
import Item from '../models/Item.js';
import Task from '../models/Task.js';
import MaintenanceTask from '../models/MaintenanceTask.js';
import Document from '../models/Document.js';
import ServiceRecord from '../models/ServiceRecord.js';
import ServicePhoto from '../models/ServicePhoto.js';
import Notification from '../models/Notification.js';
import Event from '../models/Event.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { HttpError } from '../utils/httpError.js';
import { PHONE_TAKEN } from '../middleware/errorHandler.js';
import { normalizePhone, PHONE_MESSAGE } from '../utils/phone.js';
import { publicUser, signToken } from './auth.js';

// User routes. Mounted at /users in app.js. Every route needs a login token.
//
// For everyone, about their own account only:
//   GET    /users/me     your profile (never the password hash)
//   DELETE /users/me     delete your account and everything you own; needs
//                        your password in the body: { "password": "..." }
//
// Admins only (role 'admin' in the database), for running the service:
//   GET    /users        list accounts
//   GET    /users/:id    one account
//   DELETE /users/:id    delete an account and everything it owns
//
// There is no POST /users: accounts are created with /api/auth/signup, which
// sets a password.
const router = express.Router();
router.use(requireAuth);

// The logged-in user, freshly loaded. A token can outlive its account (deleted
// since the token was issued), so that counts as logged out.
async function currentUser(req) {
  const user = await User.findById(req.userId);
  if (!user) throw new HttpError(401, 'Your account no longer exists. Please sign up or log in again.');
  return user;
}

// Admin check against the database, not the token: a token says what the role
// was when it was issued (up to 7 days ago), and roles can change.
async function requireAdmin(req, res, next) {
  const user = await currentUser(req);
  if (user.role !== 'admin') throw new HttpError(403, 'Only admins can do that.');
  next();
}

// Deletes the account and what it owns: bikes, items and tasks.
async function deleteAccount(userId) {
  await Promise.all([
    Bike.deleteMany({ owner: userId }),
    Item.deleteMany({ userId }),
    Task.deleteMany({ userId }),
    MaintenanceTask.deleteMany({ owner: userId }),
    Document.deleteMany({ owner: userId }),
    Notification.deleteMany({ user: userId }),
    ServiceRecord.deleteMany({ owner: userId }),
    ServicePhoto.deleteMany({ owner: userId }),
    Event.deleteMany({ owner: userId }),
  ]);
  return User.findByIdAndDelete(userId);
}

// ---- Your own account ------------------------------------------------------
// These come before /:id so "me" is never read as an id.

router.get('/me', async (req, res) => {
  res.json(await currentUser(req)); // toJSON leaves out passwordHash
});

// Your email preferences: { seasonalEmails: true | false }.
router.put(
  '/me/preferences',
  checkExact([
    body('seasonalEmails').isBoolean({ strict: true }).withMessage('seasonalEmails must be true or false (not in quotes)'),
  ], { message: 'The only preference is seasonalEmails.' }),
  validate,
  async (req, res) => {
    const user = await currentUser(req);
    user.seasonalEmails = req.body.seasonalEmails;
    await user.save();
    res.json(user);
  },
);

// Your mobile number, for resetting a forgotten password by text.
// Body: { phone, password }; phone "" removes it. Needs your password, so a
// borrowed, logged-in phone can't quietly switch the number to its own.
router.put(
  '/me/phone',
  checkExact([
    body('phone').isString().withMessage(PHONE_MESSAGE).bail()
      .custom((value) => value.trim() === '' || normalizePhone(value) !== null).withMessage(PHONE_MESSAGE),
    body('password').isString().withMessage('Enter your password to change your phone number.').bail()
      .notEmpty().withMessage('Enter your password to change your phone number.'),
  ], { message: 'Send only phone and password.' }),
  validate,
  async (req, res) => {
    const user = await currentUser(req);
    if (!(await user.checkPassword(req.body.password))) {
      throw new HttpError(403, 'That password is not correct.');
    }
    const phone = req.body.phone.trim() === '' ? undefined : normalizePhone(req.body.phone);
    if (phone && (await User.exists({ phone, _id: { $ne: user._id } }))) {
      throw new HttpError(409, PHONE_TAKEN);
    }
    user.phone = phone;
    await user.save();
    res.json(user);
  },
);

// Change your password: { currentPassword, newPassword }. Ends every other
// login (tokenVersion + 1) and answers { token, user } so this device stays
// logged in with a fresh token.
router.put(
  '/me/password',
  checkExact([
    body('currentPassword').isString().withMessage('Enter your current password').bail()
      .notEmpty().withMessage('Enter your current password'),
    body('newPassword').isString().withMessage('Enter a new password').bail()
      .isLength({ min: 8 }).withMessage('New password must be at least 8 characters long').bail()
      .custom((value) => Buffer.byteLength(value, 'utf8') <= 72).withMessage('New password must be 72 characters or fewer'),
  ], { message: 'Send only currentPassword and newPassword.' }),
  validate,
  async (req, res) => {
    const user = await currentUser(req);
    if (!(await user.checkPassword(req.body.currentPassword))) {
      throw new HttpError(403, 'Your current password is not correct.');
    }
    user.passwordHash = await User.hashPassword(req.body.newPassword);
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    await user.save();
    res.json({ token: signToken(user), user: publicUser(user) });
  },
);

router.delete(
  '/me',
  body('password').isString().withMessage('Enter your password to delete your account.').bail().notEmpty().withMessage('Enter your password to delete your account.'),
  validate,
  async (req, res) => {
    const user = await currentUser(req);
    // A stolen or forgotten-open session alone can't delete the account.
    if (!(await user.checkPassword(req.body.password))) {
      throw new HttpError(403, 'That password is not correct.');
    }
    await deleteAccount(user._id);
    res.json({ message: 'Your account and everything in it have been deleted.' });
  },
);

// ---- Admins only -------------------------------------------------------------

const idRule = [param('id').isMongoId().withMessage('User id is not valid'), validate];

router.get('/', requireAdmin, async (req, res) => {
  res.json(await User.find().sort('-createdAt _id').limit(100));
});

router.get('/:id', requireAdmin, idRule, async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw new HttpError(404, 'User not found');
  res.json(user);
});

router.delete('/:id', requireAdmin, idRule, async (req, res) => {
  if (req.params.id === req.userId) {
    throw new HttpError(400, 'Use DELETE /users/me, with your password, to delete your own account.');
  }
  const user = await deleteAccount(req.params.id);
  if (!user) throw new HttpError(404, 'User not found');
  res.json({ message: 'User deleted', id: user._id });
});

export default router;
