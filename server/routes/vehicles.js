import express from 'express';
import { query } from 'express-validator';
import { validate } from '../middleware/validate.js';
import { HttpError } from '../utils/httpError.js';
import { catalogue, sampleRecords, serviceOptions } from '../data/vehicles.js';
import { specsFor } from '../data/specs.js';
import { recommendedSchedule } from '../data/schedules.js';

// Vehicle routes. Mounted at /api/vehicles in app.js:
//   GET /api/vehicles
//       The makes and models for the drop-downs:
//       { makes: [{ make, models: [{ model, type }] }] }
//   GET /api/vehicles/maintenance?make=Can-Am&model=Spyder%20RT
//       A sample service history for that vehicle, newest first:
//       { vehicle: { make, model, type }, sample: true,
//         records: [{ id, date, odometer, service, work: [..], cost, shop }] }
//   GET /api/vehicles/services?make=Honda&model=Rebel%20500
//       The services a rider can pick on the "Log a service" form, suited to
//       that vehicle: { services: ['Oil and filter change', ...] }. Make and
//       model are optional; an unknown vehicle gets the full list.
//   GET /api/vehicles/schedule?make=Honda&model=Rebel%20500
//       The maker's recommended maintenance intervals:
//       { vehicle, tasks: [{ title, intervalMiles, intervalMonths }], note }
//   GET /api/vehicles/specs?make=Honda&model=Rebel%20500
//       Quick-reference specs (oil, tires, drive, plug, battery, torque):
//       { vehicle: { make, model, type }, specs: {..}, note }
//
// Both are the same for everyone and contain nothing personal, so no login
// is needed. The data lives in data/vehicles.js.
const router = express.Router();

const MAKE_MESSAGE = 'Choose a make, for example ?make=Honda';
const MODEL_MESSAGE = 'Choose a model, for example &model=Gold Wing Tour';

router.get('/', (req, res) => {
  res.json({ makes: catalogue() });
});

// ?make=&model=, both required.
const vehicleQuery = [
  query('make').isString().withMessage(MAKE_MESSAGE).bail().trim().notEmpty().withMessage(MAKE_MESSAGE),
  query('model').isString().withMessage(MODEL_MESSAGE).bail().trim().notEmpty().withMessage(MODEL_MESSAGE),
  validate,
];

router.get(
  '/maintenance',
  ...vehicleQuery,
  (req, res) => {
    const history = sampleRecords(req.query.make, req.query.model);
    if (!history) {
      throw new HttpError(404, `We don't have sample service records for the ${req.query.make} ${req.query.model}.`);
    }
    res.json({ ...history, sample: true });
  },
);

router.get('/services', (req, res) => {
  const text = (value) => (typeof value === 'string' ? value : '');
  res.json({ services: serviceOptions(text(req.query.make), text(req.query.model)) });
});

// GET /api/vehicles/schedule?make=Honda&model=Rebel%20500
// The maker's recommended maintenance intervals for that vehicle:
// { vehicle, tasks: [{ title, intervalMiles, intervalMonths }], note }
router.get('/schedule', ...vehicleQuery, (req, res) => {
  const schedule = recommendedSchedule(req.query.make, req.query.model);
  if (!schedule) {
    throw new HttpError(404, `We don't have a recommended schedule for the ${req.query.make} ${req.query.model} yet.`);
  }
  res.json(schedule);
});

router.get('/specs', ...vehicleQuery, (req, res) => {
  const sheet = specsFor(req.query.make, req.query.model);
  if (!sheet) {
    throw new HttpError(404, `We don't have specs for the ${req.query.make} ${req.query.model} yet.`);
  }
  res.json(sheet);
});

export default router;
