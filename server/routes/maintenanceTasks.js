import express from 'express';
import { body, checkExact, matchedData, param } from 'express-validator';
import Bike, { ODOMETER_MAX } from '../models/Bike.js';
import MaintenanceTask from '../models/MaintenanceTask.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { HttpError } from '../utils/httpError.js';
import { isoDay, latestDay, parseDay } from '../utils/dates.js';
import { taskDue } from '../services/dueItems.js';

// A bike's maintenance schedule: recurring jobs such as "Oil change every
// 5,000 miles or 12 months". Mounted at /api/bikes/:bikeId/tasks in app.js:
//   GET    /api/bikes/:bikeId/tasks          soonest due first
//   POST   /api/bikes/:bikeId/tasks
//   PUT    /api/bikes/:bikeId/tasks/:taskId  change any fields (e.g. "done today")
//   DELETE /api/bikes/:bikeId/tasks/:taskId
//
// Each task comes back with `due`: { dueDate, dueOdometer, daysLeft,
// milesLeft, status } where status is ok, soon, urgent or expired (overdue).
// Only your own bikes: someone else's is 404 "Bike not found".
const router = express.Router({ mergeParams: true });
router.use(requireAuth);

const FIELDS = ['title', 'intervalMiles', 'intervalMonths', 'lastDoneOdometer', 'lastDoneDate'];
export const INTERVAL_MILES_MAX = 100_000;
const isWhole = (n) => typeof n === 'number' && Number.isInteger(n);

function taskRules({ partial }) {
  const field = (name) => {
    const chain = body(name);
    if (partial) chain.optional({ values: 'undefined' });
    return chain.exists({ values: 'null' }).withMessage(`${LABELS[name]} is required`).bail();
  };
  return checkExact(
    [
      field('title')
        .isString().withMessage('Title must be text').bail()
        .trim()
        .notEmpty().withMessage('Title cannot be blank').bail()
        .isLength({ max: 100 }).withMessage('Title must be 100 characters or fewer'),
      field('intervalMiles')
        .custom((n) => isWhole(n) && n >= 1 && n <= INTERVAL_MILES_MAX)
        .withMessage(`Every how many miles must be a whole number from 1 to ${INTERVAL_MILES_MAX.toLocaleString('en-US')}, not in quotes`),
      field('intervalMonths')
        .custom((n) => isWhole(n) && n >= 1 && n <= 120)
        .withMessage('Every how many months must be a whole number from 1 to 120, not in quotes'),
      field('lastDoneOdometer')
        .custom((n) => isWhole(n) && n >= 0 && n <= ODOMETER_MAX)
        .withMessage(`Odometer when last done must be a whole number of miles from 0 to ${ODOMETER_MAX.toLocaleString('en-US')}, not in quotes`),
      field('lastDoneDate')
        .custom((text) => parseDay(text) !== null)
        .withMessage('Date last done must be a real day written as YYYY-MM-DD, for example 2026-12-11').bail()
        .custom((text) => parseDay(text) <= latestDay())
        .withMessage('Date last done cannot be in the future'),
    ],
    {
      locations: ['body'],
      message: (fields) => {
        const names = fields.map((f) => f.path);
        return `${names.length === 1 ? 'Unknown field' : 'Unknown fields'}: ${names.join(', ')}. Allowed fields are ${FIELDS.join(', ')}.`;
      },
    }
  );
}

const LABELS = {
  title: 'Title',
  intervalMiles: 'Every how many miles',
  intervalMonths: 'Every how many months',
  lastDoneOdometer: 'Odometer when last done',
  lastDoneDate: 'Date last done',
};

function requireObjectBody(req, res, next) {
  const b = req.body;
  if (b === null || typeof b !== 'object' || Array.isArray(b)) {
    return next(new HttpError(400, 'Request body must be a JSON object, for example { "title": "Oil change", "intervalMiles": 5000, "intervalMonths": 12, "lastDoneOdometer": 12000, "lastDoneDate": "2026-12-01" }'));
  }
  next();
}

const bikeIdRule = param('bikeId').isMongoId().withMessage('Bike id is not valid');
const taskIdRule = param('taskId').isMongoId().withMessage('Task id is not valid');

async function ownBike(req) {
  const bike = await Bike.findOne({ _id: req.params.bikeId, owner: req.userId }).lean();
  if (!bike) throw new HttpError(404, 'Bike not found');
  return bike;
}

async function ownTask(req, bike) {
  const task = await MaintenanceTask.findOne({ _id: req.params.taskId, bike: bike._id, owner: req.userId });
  if (!task) throw new HttpError(404, 'Maintenance task not found');
  return task;
}

function toJson(task, bike) {
  const t = task.toObject ? task.toObject() : task;
  return { ...t, lastDoneDate: isoDay(t.lastDoneDate), due: taskDue(t, bike) };
}

const toFields = (data) => ({
  ...data,
  ...(data.lastDoneDate !== undefined ? { lastDoneDate: parseDay(data.lastDoneDate) } : {}),
});

router.get('/', bikeIdRule, validate, async (req, res) => {
  const bike = await ownBike(req);
  const tasks = await MaintenanceTask.find({ bike: bike._id, owner: req.userId }).lean();
  const list = tasks.map((t) => toJson(t, bike));
  // Most pressing first: overdue, then by days and miles left.
  const rank = { expired: 0, urgent: 1, soon: 2, ok: 3 };
  list.sort((a, b) => rank[a.due.status] - rank[b.due.status] || a.due.daysLeft - b.due.daysLeft || a.title.localeCompare(b.title));
  res.json(list);
});

router.post('/', bikeIdRule, requireObjectBody, taskRules({ partial: false }), validate, async (req, res) => {
  const bike = await ownBike(req);
  const data = matchedData(req, { locations: ['body'] });
  const task = await MaintenanceTask.create({ ...toFields(data), owner: req.userId, bike: bike._id });
  res.status(201).json(toJson(task, bike));
});

router.put('/:taskId', bikeIdRule, taskIdRule, requireObjectBody, taskRules({ partial: true }), validate, async (req, res) => {
  const data = matchedData(req, { locations: ['body'] });
  if (Object.keys(data).length === 0) {
    throw new HttpError(400, `Nothing to update. Send at least one of: ${FIELDS.join(', ')}.`);
  }
  const bike = await ownBike(req);
  const task = await ownTask(req, bike);
  task.set(toFields(data));
  await task.save();
  res.json(toJson(task, bike));
});

router.delete('/:taskId', bikeIdRule, taskIdRule, validate, async (req, res) => {
  const bike = await ownBike(req);
  const task = await ownTask(req, bike);
  await task.deleteOne();
  res.json({ message: 'Maintenance task deleted', id: task._id });
});

export default router;
