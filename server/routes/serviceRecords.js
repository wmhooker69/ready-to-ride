import express from 'express';
import { body, checkExact, matchedData, param } from 'express-validator';
import Bike, { ODOMETER_MAX } from '../models/Bike.js';
import ServiceRecord, { COST_MAX, SERVICE_NAME_MAX, SERVICES_MAX } from '../models/ServiceRecord.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { HttpError } from '../utils/httpError.js';

// A rider's own service records for one bike. Mounted at
// /api/bikes/:bikeId/services in app.js:
//   GET    /api/bikes/:bikeId/services             newest first
//   POST   /api/bikes/:bikeId/services             log a completed service
//   DELETE /api/bikes/:bikeId/services/:recordId
//
// The bike is always loaded with owner: req.userId, so someone else's bike
// (or a record on it) gets the same 404 as one that doesn't exist.
const router = express.Router({ mergeParams: true });
router.use(requireAuth);

const FIELDS = ['services', 'date', 'odometer', 'cost', 'shop', 'notes'];
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// "2026-12-11" -> a Date at midnight UTC, or null if it isn't a real day
// (2026-02-30 is refused, not rolled into March).
function parseDay(text) {
  if (typeof text !== 'string' || !DATE_PATTERN.test(text)) return null;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text) ? date : null;
}

// Latest date allowed: tomorrow in UTC, so a rider whose "today" is already
// tomorrow in UTC (or still yesterday) is never refused for logging today.
const latestDay = () => new Date(Date.now() + 24 * 60 * 60 * 1000);

const isWholeNumber = (value) => typeof value === 'number' && Number.isInteger(value);

const bikeIdRule = param('bikeId').isMongoId().withMessage('Bike id is not valid');

const createRules = checkExact(
  [
    body('services')
      .isArray({ min: 1, max: SERVICES_MAX })
      .withMessage(`Choose at least one service (up to ${SERVICES_MAX})`).bail()
      .custom((list) => list.every((s) => typeof s === 'string' && s.trim() !== ''))
      .withMessage('Each service must be text, and not blank').bail()
      .custom((list) => list.every((s) => s.trim().length <= SERVICE_NAME_MAX))
      .withMessage(`Each service must be ${SERVICE_NAME_MAX} characters or fewer`)
      .customSanitizer((list) => [...new Set(list.map((s) => s.trim()))]),

    body('date')
      .exists({ values: 'null' }).withMessage('Date is required').bail()
      .custom((text) => parseDay(text) !== null)
      .withMessage('Date must be a real day written as YYYY-MM-DD, for example 2026-12-11').bail()
      .custom((text) => parseDay(text) <= latestDay())
      .withMessage('Date cannot be in the future'),

    body('odometer')
      .exists({ values: 'null' }).withMessage('Odometer is required').bail()
      .custom((miles) => isWholeNumber(miles) && miles >= 0)
      .withMessage('Odometer must be a whole number of miles, 0 or more, not in quotes').bail()
      .custom((miles) => miles <= ODOMETER_MAX)
      .withMessage(`Odometer must be ${ODOMETER_MAX.toLocaleString('en-US')} miles or less`),

    // Optional: null or left out means "not entered".
    body('cost')
      .optional({ values: 'null' })
      .custom((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= COST_MAX)
      .withMessage(`Cost must be a number of dollars from 0 to ${COST_MAX.toLocaleString('en-US')}, not in quotes`)
      .customSanitizer((n) => Math.round(n * 100) / 100),

    body('shop')
      .optional({ values: 'undefined' })
      .isString().withMessage('Shop must be text').bail()
      .trim()
      .isLength({ max: 100 }).withMessage('Shop must be 100 characters or fewer'),

    body('notes')
      .optional({ values: 'undefined' })
      .isString().withMessage('Notes must be text').bail()
      .trim()
      .isLength({ max: 1000 }).withMessage('Notes must be 1000 characters or fewer'),
  ],
  {
    locations: ['body'],
    message: (fields) => {
      const names = fields.map((f) => f.path);
      const label = names.length === 1 ? 'Unknown field' : 'Unknown fields';
      return `${label}: ${names.join(', ')}. Allowed fields are ${FIELDS.join(', ')}.`;
    },
  }
);

function requireObjectBody(req, res, next) {
  const b = req.body;
  if (b === null || typeof b !== 'object' || Array.isArray(b)) {
    return next(new HttpError(400, 'Request body must be a JSON object, for example { "services": ["Oil and filter change"], "date": "2026-12-11", "odometer": 12400 }'));
  }
  next();
}

// The rider's own bike from the URL, or 404.
async function ownBike(req) {
  const bike = await Bike.findOne({ _id: req.params.bikeId, owner: req.userId });
  if (!bike) throw new HttpError(404, 'Bike not found');
  return bike;
}

const toJson = (record) => {
  const r = record.toObject ? record.toObject() : record;
  return { ...r, date: r.date.toISOString().slice(0, 10) };
};

router.get('/', bikeIdRule, validate, async (req, res) => {
  const bike = await ownBike(req);
  const records = await ServiceRecord.find({ bike: bike._id, owner: req.userId })
    .sort({ date: -1, odometer: -1, createdAt: -1 })
    .lean();
  res.json(records.map(toJson));
});

router.post('/', bikeIdRule, requireObjectBody, createRules, validate, async (req, res) => {
  const bike = await ownBike(req);
  const data = matchedData(req, { locations: ['body'] });

  const record = await ServiceRecord.create({
    services: data.services,
    date: parseDay(data.date),
    odometer: data.odometer,
    cost: data.cost ?? null,
    shop: data.shop ?? '',
    notes: data.notes ?? '',
    owner: req.userId,
    bike: bike._id,
  });

  // A service logged at a higher mileage than the bike shows means the bike
  // has been ridden since: move its odometer up (never down).
  let odometerUpdated = false;
  if (data.odometer > (bike.odometer ?? 0)) {
    await Bike.updateOne({ _id: bike._id, owner: req.userId }, { $max: { odometer: data.odometer } });
    odometerUpdated = true;
  }

  res.status(201).json({ ...toJson(record), odometerUpdated });
});

router.delete(
  '/:recordId',
  bikeIdRule,
  param('recordId').isMongoId().withMessage('Service record id is not valid'),
  validate,
  async (req, res) => {
    const bike = await ownBike(req);
    const record = await ServiceRecord.findOneAndDelete({ _id: req.params.recordId, bike: bike._id, owner: req.userId });
    if (!record) throw new HttpError(404, 'Service record not found');
    res.json({ message: 'Service record deleted', id: record._id });
  },
);

export default router;
