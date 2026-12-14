import express from 'express';
import { body, checkExact, matchedData, param, query } from 'express-validator';
import mongoose from 'mongoose';
import Event, { EVENT_KINDS } from '../models/Event.js';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { HttpError } from '../utils/httpError.js';
import { DAY_PATTERN, isoDay, parseDay } from '../utils/dates.js';
import { US_STATES } from '../data/states.js';
import { CLEAN_MESSAGE, isClean } from '../utils/cleanText.js';
import { eventEndsAt } from '../utils/eventTime.js';

// Local events riders post for each other (the landing page's Local
// Events box). Mounted at /api/events:
//   GET    /api/events?state=NC   upcoming events, soonest first (no login);
//                                 an event leaves the list when its date and
//                                 start time pass (models/Event.js)
//   GET    /api/events/mine       the ones you posted (login)
//   POST   /api/events            post one (login)
//   DELETE /api/events/:id        delete one you posted (admins: any)
// Nobody's account details are shown: the public list has no poster.
// Text is checked for profanity, slurs and insults (utils/cleanText.js).
const router = express.Router();

export const MAX_UPCOMING_PER_RIDER = 20; // keeps one account from flooding the list
const LIST_LIMIT = 50;
const MAX_DAYS_AHEAD = 730;
const DAY = 24 * 60 * 60 * 1000;

// Not over yet: its date and start time haven't passed in its own state.
const notOver = () => ({ endsAt: { $gt: new Date() } });

// Yesterday, so a date that is still today somewhere passes the first check;
// the exact time is checked against the event's own state after that.
const fromDay = () => new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()) - DAY);

// What everyone sees: the event, without who posted it.
const publicEvent = (e) => ({
  _id: e._id,
  title: e.title,
  kind: e.kind,
  date: isoDay(e.date),
  time: e.time,
  venue: e.venue,
  city: e.city,
  state: e.state,
  link: e.link,
});

router.get(
  '/',
  query('state').optional().isString().bail().toUpperCase()
    .isIn(Object.keys(US_STATES)).withMessage('state must be a US state code, for example ?state=NC'),
  validate,
  async (req, res) => {
    const { state } = matchedData(req);
    const events = await Event.find({ ...notOver(), ...(state ? { state } : {}) })
      .sort({ date: 1, time: 1, _id: 1 })
      .limit(LIST_LIMIT)
      .lean();
    res.json(events.map(publicEvent));
  }
);

router.get('/mine', requireAuth, async (req, res) => {
  const events = await Event.find({ owner: req.userId, ...notOver() }).sort({ date: 1, time: 1 }).lean();
  res.json(events.map(publicEvent));
});

const text = (field, label, max, { optional = false } = {}) => {
  let rule = body(field);
  if (optional) rule = rule.optional({ values: 'null' });
  else rule = rule.exists({ values: 'null' }).withMessage(`${label} is required`).bail();
  rule = rule.isString().withMessage(`${label} must be text`).bail().trim();
  if (!optional) rule = rule.notEmpty().withMessage(`${label} is required`).bail();
  return rule.isLength({ max }).withMessage(`${label} must be ${max} characters or fewer`).bail()
    // Everyone sees these on the home page: no profanity, slurs or insults.
    .custom(isClean).withMessage(`${label}: ${CLEAN_MESSAGE}`);
};

router.post(
  '/',
  requireAuth,
  checkExact([
    text('title', 'Event name', 100),
    // isString first: isIn alone lets ["bike-night"] (a list) through.
    body('kind').isString().withMessage('Choose what kind of event it is').bail()
      .isIn(EVENT_KINDS).withMessage('Choose what kind of event it is'),
    body('date').isString().withMessage('Date must look like 2027-05-14').bail()
      .matches(DAY_PATTERN).withMessage('Date must look like 2027-05-14').bail()
      .custom((value) => parseDay(value) !== null).withMessage('That date does not exist').bail()
      .custom((value) => parseDay(value) >= fromDay()).withMessage('The date has already passed').bail()
      .custom((value) => parseDay(value) <= new Date(Date.now() + MAX_DAYS_AHEAD * DAY)).withMessage('The date must be within the next two years'),
    // Required, so every event leaves the list exactly when it starts.
    body('time').exists({ values: 'falsy' }).withMessage('Choose a start time').bail()
      .isString().withMessage('Time must look like 18:30').bail()
      .matches(/^([01]\d|2[0-3]):[0-5]\d$/).withMessage('Time must look like 18:30'),
    text('venue', 'Place', 120),
    text('city', 'City', 80),
    body('state').isString().withMessage('Choose a state').bail().toUpperCase()
      .isIn(Object.keys(US_STATES)).withMessage('Choose a state'),
    body('link').optional({ values: 'falsy' }).isString().bail().trim()
      .isLength({ max: 300 }).withMessage('Link must be 300 characters or fewer').bail()
      .isURL({ protocols: ['https', 'http'], require_protocol: true }).withMessage('Link must be a web address starting with https://').bail()
      .custom(isClean).withMessage(`Link: ${CLEAN_MESSAGE}`),
  ], { message: 'Send only title, kind, date, time, venue, city, state and link.' }),
  validate,
  async (req, res) => {
    const values = matchedData(req);
    // Today, but the start time has already gone by where the event is.
    if (eventEndsAt({ date: parseDay(values.date), time: values.time, state: values.state }) <= new Date()) {
      throw new HttpError(400, 'That time has already passed');
    }
    const upcoming = await Event.countDocuments({ owner: req.userId, ...notOver() });
    if (upcoming >= MAX_UPCOMING_PER_RIDER) {
      throw new HttpError(429, `You can have up to ${MAX_UPCOMING_PER_RIDER} upcoming events posted at once. Delete one to add another.`);
    }
    const event = await Event.create({
      ...values,
      date: parseDay(values.date),
      time: values.time,
      link: values.link ?? '',
      owner: req.userId,
    });
    res.status(201).json(publicEvent(event));
  }
);

router.delete(
  '/:id',
  requireAuth,
  param('id').isMongoId().withMessage('Event id is not valid'),
  validate,
  async (req, res) => {
    const me = await User.findById(req.userId).select('role').lean();
    const filter = { _id: req.params.id, ...(me?.role === 'admin' ? {} : { owner: new mongoose.Types.ObjectId(req.userId) }) };
    const deleted = await Event.findOneAndDelete(filter);
    if (!deleted) throw new HttpError(404, 'Event not found');
    res.json({ message: `Deleted ${deleted.title}.` });
  }
);

export default router;
