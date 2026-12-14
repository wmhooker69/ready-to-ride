import express from 'express';
import { body, checkExact, matchedData, param } from 'express-validator';
import Bike, { BIKE_TYPES, MIN_YEAR, ODOMETER_MAX, VIN_PATTERN, maxYear } from '../models/Bike.js';
import User from '../models/User.js';
import MaintenanceTask from '../models/MaintenanceTask.js';
import Document from '../models/Document.js';
import ServiceRecord from '../models/ServiceRecord.js';
import ServicePhoto from '../models/ServicePhoto.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { HttpError } from '../utils/httpError.js';

// Bike routes. Mounted at /api/bikes in app.js:
//   POST /api/bikes          GET /api/bikes
//   GET /api/bikes/:id       PUT /api/bikes/:id       DELETE /api/bikes/:id
//
// Every route needs a login token, and every database query is filtered by
// owner: req.userId (the id from the verified token). So a rider only ever
// sees or changes their own bikes, and someone else's bike gets the same
// 404 as one that doesn't exist: the API never confirms another rider's
// bike is there.
const router = express.Router();
router.use(requireAuth);

const TEXT_MAX = 50;
const FIELDS = ['type', 'make', 'model', 'year', 'nickname', 'vin', 'odometer'];

// ---- Validation rules (express-validator) ---------------------------------
// One factory builds the rules for both create and update. On create, type,
// make, model and year are required. On update ({ partial: true }) every
// field is optional, but a field that is sent must still pass its rule, and
// null counts as "sent" (so { "type": null } can't wipe a required field).
// Each rule stops at its first failure (.bail()), so one message per field.

// Year and odometer must be real JSON numbers: "2021" in quotes is refused
// rather than guessed at.
const isWholeNumber = (value) => typeof value === 'number' && Number.isInteger(value);

function bikeRules({ partial }) {
  // Required on create; on update, skipped only when left out entirely.
  const field = (name, required) => {
    const chain = body(name);
    if (partial || !required) chain.optional({ values: 'undefined' });
    return chain;
  };

  const requiredText = (name, label) =>
    field(name, true)
      .exists({ values: 'null' }).withMessage(`${label} is required`).bail()
      .isString().withMessage(`${label} must be text`).bail()
      .trim()
      .notEmpty().withMessage(`${label} cannot be blank`).bail()
      .isLength({ max: TEXT_MAX }).withMessage(`${label} must be ${TEXT_MAX} characters or fewer`);

  return checkExact(
    [
      // The owner always comes from the login token, never from the body.
      // userId is refused too, in case a caller uses the older name.
      body(['owner', 'userId'])
        .not().exists().withMessage('Do not send owner. A bike always belongs to the account you are logged in as.'),

      field('type', true)
        .exists({ values: 'null' }).withMessage('Type is required').bail()
        // isString first: isIn alone lets ["trike"] (a list) through.
        .isString().withMessage(`Type must be one of ${BIKE_TYPES.join(', ')} (lowercase)`).bail()
        .isIn(BIKE_TYPES).withMessage(`Type must be one of ${BIKE_TYPES.join(', ')} (lowercase)`),

      requiredText('make', 'Make'),
      requiredText('model', 'Model'),

      field('year', true)
        .exists({ values: 'null' }).withMessage('Year is required').bail()
        .custom(isWholeNumber).withMessage('Year must be a whole number, not in quotes, for example 2021').bail()
        .custom((year) => year >= MIN_YEAR && year <= maxYear())
        .withMessage(() => `Year must be between ${MIN_YEAR} and ${maxYear()}`),

      // Optional; may be blank.
      field('nickname', false)
        .isString().withMessage('Nickname must be text').bail()
        .trim()
        .isLength({ max: TEXT_MAX }).withMessage(`Nickname must be ${TEXT_MAX} characters or fewer`),

      // Optional. Blank clears it; otherwise 17 characters without I, O or Q,
      // stored uppercase.
      field('vin', false)
        .isString().withMessage('VIN must be text').bail()
        .trim()
        .toUpperCase()
        .custom((vin) => vin === '' || VIN_PATTERN.test(vin))
        .withMessage('VIN must be 17 letters and digits, without I, O or Q. Leave it blank for bikes made before 1981.'),

      // Optional; whole miles from 0 to ODOMETER_MAX.
      field('odometer', false)
        .custom((miles) => isWholeNumber(miles) && miles >= 0)
        .withMessage('Odometer must be a whole number of miles, 0 or more, not in quotes').bail()
        .custom((miles) => miles <= ODOMETER_MAX)
        .withMessage(`Odometer must be ${ODOMETER_MAX.toLocaleString('en-US')} miles or less`),
    ],
    {
      // Any field not listed above (_id, createdAt, color, ...) is refused
      // by name rather than silently dropped.
      locations: ['body'],
      message: (fields) => {
        const names = fields.map((f) => f.path);
        const label = names.length === 1 ? 'Unknown field' : 'Unknown fields';
        return `${label}: ${names.join(', ')}. Allowed fields are ${FIELDS.join(', ')}.`;
      },
    }
  );
}

// The body has to be a JSON object: an array or a bare value has no fields.
function requireObjectBody(req, res, next) {
  const b = req.body;
  if (b === null || typeof b !== 'object' || Array.isArray(b)) {
    return next(new HttpError(400, 'Request body must be a JSON object, for example { "type": "spyder", "make": "Can-Am", "model": "Spyder RT", "year": 2021 }'));
  }
  next();
}

// :id must look like a MongoDB id, so /api/bikes/abc gets a clear 400
// instead of a database error.
const idRule = param('id').isMongoId().withMessage('Bike id is not valid');

const createRules = [requireObjectBody, bikeRules({ partial: false }), validate];
const updateRules = [idRule, requireObjectBody, bikeRules({ partial: true }), validate];

// Only the bike fields that passed the rules, with their trimmed/uppercased
// values. Never the raw body, so nothing unchecked reaches the database.
// matchedData also lists the passing "don't send owner" check as
// owner: undefined, so keep just the bike fields that were actually sent.
function bikeData(req) {
  const checked = matchedData(req, { locations: ['body'] });
  return Object.fromEntries(FIELDS.filter((f) => checked[f] !== undefined).map((f) => [f, checked[f]]));
}

const NOT_FOUND = 'Bike not found';

// ---- Routes ----------------------------------------------------------------

// POST /api/bikes
// Body: type, make, model, year required; nickname, vin, odometer optional.
router.post('/', createRules, async (req, res) => {
  // A token can outlive its account (it stays valid for up to 7 days).
  if (!(await User.exists({ _id: req.userId }))) {
    throw new HttpError(401, 'Your account no longer exists. Please sign up again.');
  }

  // owner comes from the token. create() also runs the schema's validators.
  const bike = await Bike.create({ ...bikeData(req), owner: req.userId });
  res.status(201).json(bike);
});

// GET /api/bikes
// My bikes, newest first. _id breaks ties so the order never changes
// between requests.
router.get('/', async (req, res) => {
  const bikes = await Bike.find({ owner: req.userId }).sort('-createdAt -_id'); // same moment: newer id first
  res.json(bikes);
});

// GET /api/bikes/:id
router.get('/:id', idRule, validate, async (req, res) => {
  const bike = await Bike.findOne({ _id: req.params.id, owner: req.userId });
  if (!bike) throw new HttpError(404, NOT_FOUND);
  res.json(bike);
});

// PUT /api/bikes/:id
// Any of the create fields; only the ones sent are changed.
router.put('/:id', updateRules, async (req, res) => {
  const data = bikeData(req);
  if (Object.keys(data).length === 0) {
    throw new HttpError(400, `Nothing to update. Send at least one of: ${FIELDS.join(', ')}.`);
  }

  // One query that both finds the bike (only if it's mine) and changes it.
  // runValidators makes Mongoose check the schema's rules on the update too,
  // as a second line of defence behind the express-validator rules above.
  const bike = await Bike.findOneAndUpdate(
    { _id: req.params.id, owner: req.userId },
    { $set: data },
    { returnDocument: 'after', runValidators: true }
  );
  if (!bike) throw new HttpError(404, NOT_FOUND);
  res.json(bike);
});

// DELETE /api/bikes/:id
router.delete('/:id', idRule, validate, async (req, res) => {
  const bike = await Bike.findOneAndDelete({ _id: req.params.id, owner: req.userId });
  if (!bike) throw new HttpError(404, NOT_FOUND);
  // Its maintenance tasks and papers go with it.
  await Promise.all([
    MaintenanceTask.deleteMany({ bike: bike._id, owner: req.userId }),
    Document.deleteMany({ bike: bike._id, owner: req.userId }),
    ServiceRecord.deleteMany({ bike: bike._id, owner: req.userId }),
    ServicePhoto.deleteMany({ bike: bike._id, owner: req.userId }),
  ]);
  res.json({ message: 'Bike deleted', id: bike._id });
});

export default router;
