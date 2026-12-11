import express from 'express';
import { param } from 'express-validator';
import Notification from '../models/Notification.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { HttpError } from '../utils/httpError.js';
import { ensureStarterNotes } from '../services/starterNotes.js';

// The rider's in-app notifications (the bell). Mounted at /api/notifications:
//   GET  /api/notifications            { unread, notifications: newest 30 }
//   POST /api/notifications/read-all   mark them all read: { updated }
//   POST /api/notifications/:id/read   mark one read
// Only your own: someone else's is 404. The first GET also adds the starter
// reminders (Check tires, Check battery): services/starterNotes.js.
const router = express.Router();
router.use(requireAuth);

const LIMIT = 30;
const FIELDS = 'title body type level link readAt createdAt';

router.get('/', async (req, res) => {
  await ensureStarterNotes(req.userId);
  const [notifications, unread] = await Promise.all([
    Notification.find({ user: req.userId }).sort({ createdAt: -1, _id: -1 }).limit(LIMIT).select(FIELDS).lean(),
    Notification.countDocuments({ user: req.userId, readAt: null }),
  ]);
  res.json({ unread, notifications });
});

router.post('/read-all', async (req, res) => {
  const result = await Notification.updateMany({ user: req.userId, readAt: null }, { readAt: new Date() });
  res.json({ updated: result.modifiedCount });
});

router.post('/:id/read', param('id').isMongoId().withMessage('Notification id is not valid'), validate, async (req, res) => {
  const note = await Notification.findOne({ _id: req.params.id, user: req.userId });
  if (!note) throw new HttpError(404, 'Notification not found');
  if (!note.readAt) {
    note.readAt = new Date();
    await note.save();
  }
  res.json({ _id: note._id, readAt: note.readAt });
});

export default router;
