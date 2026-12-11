import express from 'express';
import { query } from 'express-validator';
import { validate } from '../middleware/validate.js';
import { HttpError } from '../utils/httpError.js';
import { catalogue, sampleRecords } from '../data/vehicles.js';

// Vehicle routes. Mounted at /api/vehicles in app.js:
//   GET /api/vehicles
//       The makes and models for the drop-downs:
//       { makes: [{ make, models: [{ model, type }] }] }
//   GET /api/vehicles/maintenance?make=Can-Am&model=Spyder%20RT
//       A sample service history for that vehicle, newest first:
//       { vehicle: { make, model, type }, sample: true,
//         records: [{ id, date, odometer, service, work: [..], cost, shop }] }
//
// Both are the same for everyone and contain nothing personal, so no login
// is needed. The data lives in data/vehicles.js.
const router = express.Router();

const MAKE_MESSAGE = 'Choose a make, for example ?make=Honda';
const MODEL_MESSAGE = 'Choose a model, for example &model=Gold Wing Tour';

router.get('/', (req, res) => {
  res.json({ makes: catalogue() });
});

router.get(
  '/maintenance',
  query('make').isString().withMessage(MAKE_MESSAGE).bail().trim().notEmpty().withMessage(MAKE_MESSAGE),
  query('model').isString().withMessage(MODEL_MESSAGE).bail().trim().notEmpty().withMessage(MODEL_MESSAGE),
  validate,
  (req, res) => {
    const history = sampleRecords(req.query.make, req.query.model);
    if (!history) {
      throw new HttpError(404, `We don't have sample service records for the ${req.query.make} ${req.query.model}.`);
    }
    res.json({ ...history, sample: true });
  },
);

export default router;
