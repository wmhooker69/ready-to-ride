import express from 'express';
import mongoose from 'mongoose';
import { body, checkExact, matchedData, param } from 'express-validator';
import Bike from '../models/Bike.js';
import Document, { DOCUMENT_KINDS } from '../models/Document.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { HttpError } from '../utils/httpError.js';
import { isoDay, parseDay } from '../utils/dates.js';
import { documentDue } from '../services/dueItems.js';

// Papers that run out: registration, insurance, inspection, license...
// Mounted at /api/documents in app.js:
//   GET    /api/documents        soonest to expire first
//   GET    /api/documents/:id
//   POST   /api/documents
//   PUT    /api/documents/:id
//   DELETE /api/documents/:id
//
// Each comes back with `due`: { dueDate, daysLeft, status } where status is
// ok, soon (30 days or less), urgent (7 or less) or expired. Only your own
// documents; `bike` is optional (a license isn't for a bike) and must be
// one of your bikes.
const router = express.Router();
router.use(requireAuth);

const FIELDS = ['kind', 'title', 'expiresOn', 'bike'];

function documentRules({ partial }) {
  const required = (name, label) => {
    const chain = body(name);
    if (partial) chain.optional({ values: 'undefined' });
    return chain.exists({ values: 'null' }).withMessage(`${label} is required`).bail();
  };
  return checkExact(
    [
      required('kind', 'Kind')
        // isString first: isIn alone lets ["insurance"] (a list) through.
        .isString().withMessage(`Kind must be one of ${DOCUMENT_KINDS.join(', ')}`).bail()
        .isIn(DOCUMENT_KINDS).withMessage(`Kind must be one of ${DOCUMENT_KINDS.join(', ')}`),
      required('title', 'Title')
        .isString().withMessage('Title must be text').bail()
        .trim()
        .notEmpty().withMessage('Title cannot be blank').bail()
        .isLength({ max: 100 }).withMessage('Title must be 100 characters or fewer'),
      required('expiresOn', 'Expiry date')
        .custom((text) => parseDay(text) !== null)
        .withMessage('Expiry date must be a real day written as YYYY-MM-DD, for example 2027-06-30'),
      // Optional; null means "not for a bike".
      body('bike')
        .optional({ values: 'null' })
        .custom((id) => typeof id === 'string' && mongoose.isValidObjectId(id))
        .withMessage('Bike must be the id of one of your bikes, or null'),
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

function requireObjectBody(req, res, next) {
  const b = req.body;
  if (b === null || typeof b !== 'object' || Array.isArray(b)) {
    return next(new HttpError(400, 'Request body must be a JSON object, for example { "kind": "insurance", "title": "Insurance", "expiresOn": "2027-06-30" }'));
  }
  next();
}

const idRule = param('id').isMongoId().withMessage('Document id is not valid');

// Turns checked fields into what's saved. A bike must be the rider's own:
// someone else's bike id gets the same answer as a made-up one.
async function toFields(req, data) {
  const fields = { ...data };
  if (data.expiresOn !== undefined) fields.expiresOn = parseDay(data.expiresOn);
  if ('bike' in req.body) {
    if (req.body.bike === null) fields.bike = null;
    else if (!(await Bike.exists({ _id: data.bike, owner: req.userId }))) {
      throw new HttpError(400, 'Choose one of your own bikes, or none');
    }
  }
  return fields;
}

const toJson = (doc) => {
  const d = doc.toObject ? doc.toObject() : doc;
  return { ...d, expiresOn: isoDay(d.expiresOn), due: documentDue(d) };
};

async function ownDocument(req) {
  const doc = await Document.findOne({ _id: req.params.id, owner: req.userId });
  if (!doc) throw new HttpError(404, 'Document not found');
  return doc;
}

router.get('/', async (req, res) => {
  const docs = await Document.find({ owner: req.userId }).sort({ expiresOn: 1, title: 1 }).lean();
  res.json(docs.map(toJson));
});

router.get('/:id', idRule, validate, async (req, res) => {
  res.json(toJson(await ownDocument(req)));
});

router.post('/', requireObjectBody, documentRules({ partial: false }), validate, async (req, res) => {
  const data = matchedData(req, { locations: ['body'] });
  const doc = await Document.create({ ...(await toFields(req, data)), owner: req.userId });
  res.status(201).json(toJson(doc));
});

router.put('/:id', idRule, requireObjectBody, documentRules({ partial: true }), validate, async (req, res) => {
  const data = matchedData(req, { locations: ['body'] });
  if (Object.keys(data).length === 0 && !('bike' in req.body)) {
    throw new HttpError(400, `Nothing to update. Send at least one of: ${FIELDS.join(', ')}.`);
  }
  const doc = await ownDocument(req);
  doc.set(await toFields(req, data));
  await doc.save();
  res.json(toJson(doc));
});

router.delete('/:id', idRule, validate, async (req, res) => {
  const doc = await ownDocument(req);
  await doc.deleteOne();
  res.json({ message: 'Document deleted', id: doc._id });
});

export default router;
