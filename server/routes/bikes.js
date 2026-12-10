import express from 'express';
import mongoose from 'mongoose';
import Bike, { BIKE_TYPES, MIN_YEAR, ODOMETER_MAX, VIN_PATTERN, maxYear } from '../models/Bike.js';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';

// Bike routes. Mounted at /api/bikes in app.js. Every route needs a login
// token and only ever sees the logged-in user's own bikes.
const router = express.Router();
router.use(requireAuth);

// Every field a caller may send. Anything else (owner, _id, createdAt, ...)
// is rejected rather than silently dropped, so the caller knows what was saved.
const ALLOWED_FIELDS = ['type', 'make', 'model', 'year', 'nickname', 'vin', 'odometer'];
const TEXT_MAX = 50;

// Checks a required-on-create text field (make, model). Returns an error
// message, or null and puts the trimmed value on data.
function checkText(body, data, field, label, { required, partial }) {
  const value = body[field];
  if (value === undefined && (partial || !required)) return null;
  if (value === undefined || value === null) return `${label} is required`;
  if (typeof value !== 'string') return `${label} must be text`;
  const trimmed = value.trim();
  if (required && trimmed === '') return `${label} cannot be blank`;
  if (trimmed.length > TEXT_MAX) return `${label} must be ${TEXT_MAX} characters or fewer`;
  data[field] = trimmed;
  return null;
}

// Checks a bike body. Returns { error } on the first problem, or { data }
// holding only the checked fields. With partial: true (updates) every field
// is optional, but any field that is sent must still pass its rule.
function validateBike(body, { partial = false } = {}) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Request body must be a JSON object, for example { "type": "spyder", "make": "Can-Am", "model": "Spyder RT", "year": 2021 }' };
  }

  // The owner always comes from the login token, never from the request.
  if ('owner' in body || 'userId' in body) {
    return { error: 'Do not send owner. A bike always belongs to the account you are logged in as.' };
  }

  const unknown = Object.keys(body).filter((key) => !ALLOWED_FIELDS.includes(key));
  if (unknown.length > 0) {
    const label = unknown.length === 1 ? 'Unknown field' : 'Unknown fields';
    return { error: `${label}: ${unknown.join(', ')}. Allowed fields are ${ALLOWED_FIELDS.join(', ')}.` };
  }

  const data = {};
  const { type, year, vin, odometer } = body;

  // type: required on create; one of the four kinds.
  if (type !== undefined || !partial) {
    if (type === undefined || type === null) return { error: 'Type is required' };
    if (!BIKE_TYPES.includes(type)) {
      return { error: `Type must be one of ${BIKE_TYPES.join(', ')} (lowercase)` };
    }
    data.type = type;
  }

  // make, model: required on create. nickname: optional, may be blank.
  const textError =
    checkText(body, data, 'make', 'Make', { required: true, partial }) ??
    checkText(body, data, 'model', 'Model', { required: true, partial }) ??
    checkText(body, data, 'nickname', 'Nickname', { required: false, partial });
  if (textError) return { error: textError };

  // year: required on create; a real whole number, not text like "2021".
  if (year !== undefined || !partial) {
    if (year === undefined || year === null) return { error: 'Year is required' };
    if (typeof year !== 'number' || !Number.isInteger(year)) {
      return { error: 'Year must be a whole number, not in quotes, for example 2021' };
    }
    if (year < MIN_YEAR || year > maxYear()) {
      return { error: `Year must be between ${MIN_YEAR} and ${maxYear()}` };
    }
    data.year = year;
  }

  // vin: optional. Blank clears it; otherwise 17 characters, no I, O or Q.
  if (vin !== undefined) {
    if (typeof vin !== 'string') return { error: 'VIN must be text' };
    const cleaned = vin.trim().toUpperCase();
    if (cleaned !== '' && !VIN_PATTERN.test(cleaned)) {
      return { error: 'VIN must be 17 letters and digits, without I, O or Q. Leave it blank for bikes made before 1981.' };
    }
    data.vin = cleaned;
  }

  // odometer: optional; whole miles from 0 to ODOMETER_MAX, not in quotes.
  if (odometer !== undefined) {
    if (typeof odometer !== 'number' || !Number.isInteger(odometer) || odometer < 0) {
      return { error: 'Odometer must be a whole number of miles, 0 or more, not in quotes' };
    }
    if (odometer > ODOMETER_MAX) {
      return { error: `Odometer must be ${ODOMETER_MAX.toLocaleString('en-US')} miles or less` };
    }
    data.odometer = odometer;
  }

  if (partial && Object.keys(data).length === 0) {
    return { error: `Nothing to update. Send at least one of: ${ALLOWED_FIELDS.join(', ')}.` };
  }

  return { data };
}

// Reject ids that can't be a MongoDB id before querying, so /api/bikes/abc
// gets a clear 400 instead of a database cast error.
router.param('id', (req, res, next, id) => {
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ message: 'Bike id is not valid' });
  }
  next();
});

// Finds the bike in the URL among the logged-in user's own bikes. Someone
// else's bike gets the same 404 as a missing one, so the API never confirms
// that another rider's bike exists. Sends the 404 and returns null if absent.
async function findOwnBike(req, res) {
  const bike = await Bike.findOne({ _id: req.params.id, owner: req.userId });
  if (!bike) {
    res.status(404).json({ message: 'Bike not found' });
    return null;
  }
  return bike;
}

// GET /api/bikes
// The logged-in user's bikes, newest first. _id breaks ties so the order is
// the same on every request.
router.get('/', async (req, res) => {
  const bikes = await Bike.find({ owner: req.userId }).sort('-createdAt _id');
  res.json(bikes);
});

// GET /api/bikes/:id
router.get('/:id', async (req, res) => {
  const bike = await findOwnBike(req, res);
  if (bike) res.json(bike);
});

// POST /api/bikes
// Body: { "type", "make", "model", "year" } required; "nickname", "vin",
// "odometer" optional.
router.post('/', async (req, res) => {
  const { error, data } = validateBike(req.body);
  if (error) return res.status(400).json({ message: error });

  // A token can outlive its account (it stays valid for up to 7 days).
  if (!(await User.exists({ _id: req.userId }))) {
    return res.status(401).json({ message: 'Your account no longer exists. Please sign up again.' });
  }

  const bike = await Bike.create({ ...data, owner: req.userId });
  res.status(201).json(bike);
});

// PUT /api/bikes/:id
// Any of the create fields; only the ones sent are changed.
router.put('/:id', async (req, res) => {
  const bike = await findOwnBike(req, res);
  if (!bike) return;

  const { error, data } = validateBike(req.body, { partial: true });
  if (error) return res.status(400).json({ message: error });

  // save() runs the schema's rules too and updates updatedAt.
  bike.set(data);
  await bike.save();
  res.json(bike);
});

// DELETE /api/bikes/:id
router.delete('/:id', async (req, res) => {
  const bike = await findOwnBike(req, res);
  if (!bike) return;

  await bike.deleteOne();
  res.json({ message: 'Bike deleted', id: bike._id });
});

export default router;
