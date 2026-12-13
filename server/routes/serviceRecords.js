import express from 'express';
import { body, checkExact, matchedData, param } from 'express-validator';
import Bike, { ODOMETER_MAX } from '../models/Bike.js';
import MaintenanceTask from '../models/MaintenanceTask.js';
import ServiceRecord, { COST_MAX, SERVICE_NAME_MAX, SERVICES_MAX } from '../models/ServiceRecord.js';
import ServicePhoto, { PHOTO_TYPES } from '../models/ServicePhoto.js';
import { looksLikeImage, uploadImage } from '../middleware/upload.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { HttpError } from '../utils/httpError.js';
import { isoDay, latestDay, parseDay } from '../utils/dates.js';

// A rider's own service records for one bike. Logging a service also marks
// any maintenance task with the same name as done (markMatchingTasksDone).
// Mounted at /api/bikes/:bikeId/services in app.js:
//   GET    /api/bikes/:bikeId/services             newest first
//   POST   /api/bikes/:bikeId/services             log a completed service
//   DELETE /api/bikes/:bikeId/services/:recordId      (its photo goes too)
//   PUT    /api/bikes/:bikeId/services/:recordId/photo   add or replace the work order photo
//                                                       (multipart/form-data, file in the field "image")
//   GET    /api/bikes/:bikeId/services/:recordId/photo   the photo itself (owner only)
//   DELETE /api/bikes/:bikeId/services/:recordId/photo
//
// Each record in a list comes back with photo: null, or { contentType, size,
// updatedAt } when it has one; the client fetches the image with the token.
//
// The bike is always loaded with owner: req.userId, so someone else's bike
// (or a record on it) gets the same 404 as one that doesn't exist.
const router = express.Router({ mergeParams: true });
router.use(requireAuth);

const FIELDS = ['services', 'date', 'odometer', 'cost', 'shop', 'notes'];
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

// photo: the record's ServicePhoto summary (no bytes), or null.
const photoInfo = (photo) =>
  photo ? { contentType: photo.contentType, size: photo.size, updatedAt: photo.updatedAt } : null;

const toJson = (record, photo = null) => {
  const r = record.toObject ? record.toObject() : record;
  return { ...r, date: isoDay(r.date), photo: photoInfo(photo) };
};

// Same name, ignoring capitals and extra spaces: "oil and filter  change"
// matches the task "Oil and filter change".
const sameName = (a, b) => a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase();

// Logging a service counts as doing the schedule task with the same name:
// its countdown restarts from this service's date and odometer. Only when
// this service is newer than the task's "last done" (a later day, or the
// same day at a higher mileage), so logging an old service never winds a
// task back. Returns [{ _id, title }] of the tasks that changed.
async function markMatchingTasksDone(owner, bikeId, record) {
  const tasks = await MaintenanceTask.find({ owner, bike: bikeId });
  const changed = [];
  for (const task of tasks) {
    if (!record.services.some((service) => sameName(service, task.title))) continue;
    const newer = record.date > task.lastDoneDate
      || (record.date.getTime() === task.lastDoneDate.getTime() && record.odometer > task.lastDoneOdometer);
    if (!newer) continue;
    task.lastDoneDate = record.date;
    task.lastDoneOdometer = record.odometer;
    await task.save();
    changed.push({ _id: task._id, title: task.title });
  }
  return changed;
}

router.get('/', bikeIdRule, validate, async (req, res) => {
  const bike = await ownBike(req);
  const records = await ServiceRecord.find({ bike: bike._id, owner: req.userId })
    .sort({ date: -1, odometer: -1, createdAt: -1 })
    .lean();
  // Which records have a photo: one query, and no image bytes.
  const photos = await ServicePhoto.find({ owner: req.userId, record: { $in: records.map((r) => r._id) } })
    .select('record contentType size updatedAt')
    .lean();
  const byRecord = new Map(photos.map((p) => [String(p.record), p]));
  res.json(records.map((r) => toJson(r, byRecord.get(String(r._id)))));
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

  const tasksUpdated = await markMatchingTasksDone(req.userId, bike._id, record);

  res.status(201).json({ ...toJson(record), odometerUpdated, tasksUpdated });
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
    await ServicePhoto.deleteOne({ record: record._id, owner: req.userId });
    res.json({ message: 'Service record deleted', id: record._id });
  },
);

// ---- The work order photo ------------------------------------------------------

const recordIdRule = param('recordId').isMongoId().withMessage('Service record id is not valid');

async function ownRecord(req) {
  const bike = await ownBike(req);
  const record = await ServiceRecord.findOne({ _id: req.params.recordId, bike: bike._id, owner: req.userId });
  if (!record) throw new HttpError(404, 'Service record not found');
  return { bike, record };
}

// PUT: add or replace. The ids are checked and the record looked up before
// the file is read, so nobody can upload against someone else's record.
router.put(
  '/:recordId/photo',
  bikeIdRule,
  recordIdRule,
  validate,
  async (req, res, next) => {
    try {
      await ownRecord(req);
      next();
    } catch (err) {
      next(err);
    }
  },
  uploadImage,
  async (req, res) => {
    const { bike, record } = await ownRecord(req);
    const file = req.file;
    if (!file) throw new HttpError(400, 'Choose a photo of the work order to upload (send it in the field "image").');
    if (!PHOTO_TYPES.includes(file.mimetype)) {
      throw new HttpError(400, 'The photo must be a JPEG, PNG or WebP image.');
    }
    // The browser's stated type can be faked: check the bytes really are that image.
    if (!looksLikeImage(file.buffer, file.mimetype)) {
      throw new HttpError(400, "That file isn't a real image. Take or choose a photo and try again.");
    }

    const photo = await ServicePhoto.findOneAndUpdate(
      { record: record._id, owner: req.userId },
      { owner: req.userId, bike: bike._id, record: record._id, contentType: file.mimetype, size: file.size, data: file.buffer },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
    ).select('contentType size updatedAt');
    res.json({ ...toJson(record, photo) });
  },
);

// GET: the image itself. no-store: no cache (not even the browser's) keeps a
// copy, so after logging out nobody on the same computer can get it back.
// nosniff so it is only ever treated as an image.
router.get('/:recordId/photo', bikeIdRule, recordIdRule, validate, async (req, res) => {
  const { record } = await ownRecord(req);
  const photo = await ServicePhoto.findOne({ record: record._id, owner: req.userId });
  if (!photo) throw new HttpError(404, 'This service has no photo.');
  res.set({
    'Content-Type': photo.contentType,
    'Content-Length': String(photo.data.length),
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': 'inline',
  });
  res.send(photo.data);
});

router.delete('/:recordId/photo', bikeIdRule, recordIdRule, validate, async (req, res) => {
  const { record } = await ownRecord(req);
  const deleted = await ServicePhoto.findOneAndDelete({ record: record._id, owner: req.userId });
  if (!deleted) throw new HttpError(404, 'This service has no photo.');
  res.json({ message: 'Photo removed', record: toJson(record, null) });
});

export default router;
