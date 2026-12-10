import express from 'express';
import mongoose from 'mongoose';
import User, { EMAIL_PATTERN, DISPLAY_NAME_MAX } from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';

// All paths here are relative to where the router is mounted (/users in server.js).
const router = express.Router();

const ALLOWED_FIELDS = ['displayName', 'email'];

// Checks a new-user body. Returns { error } or { data } with only allowed fields.
function validateUser(body) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Request body must be a JSON object, for example { "displayName": "Ada", "email": "ada@example.com" }' };
  }

  const unknown = Object.keys(body).filter((key) => !ALLOWED_FIELDS.includes(key));
  if (unknown.length > 0) {
    const label = unknown.length === 1 ? 'Unknown field' : 'Unknown fields';
    return { error: `${label}: ${unknown.join(', ')}. Allowed fields are displayName and email.` };
  }

  const { displayName, email } = body;
  if (displayName === undefined || displayName === null) return { error: 'Display name is required' };
  if (typeof displayName !== 'string') return { error: 'Display name must be text' };
  if (displayName.trim().length < 1) return { error: 'Display name cannot be blank' };
  if (displayName.trim().length > DISPLAY_NAME_MAX) return { error: `Display name must be ${DISPLAY_NAME_MAX} characters or fewer` };

  if (email === undefined || email === null) return { error: 'Email is required' };
  if (typeof email !== 'string' || !EMAIL_PATTERN.test(email.trim())) {
    return { error: 'Email must be a valid email address, for example ada@example.com' };
  }

  return { data: { displayName: displayName.trim(), email: email.trim().toLowerCase() } };
}

router.param('id', (req, res, next, id) => {
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ message: 'User id is not valid' });
  }
  next();
});

// User records hold everyone's email address, so reading them needs a login
// token. '-passwordHash' leaves the password hash out of every response.
router.get('/', requireAuth, async (req, res) => {
  const users = await User.find().select('-passwordHash').sort('-createdAt _id').limit(100);
  res.json(users);
});

router.get('/:id', requireAuth, async (req, res) => {
  const user = await User.findById(req.params.id).select('-passwordHash');
  if (!user) return res.status(404).json({ message: 'User not found' });
  res.json(user);
});

// Creating and deleting users changes data, so both need a login token.
router.post('/', requireAuth, async (req, res) => {
  const { error, data } = validateUser(req.body);
  if (error) return res.status(400).json({ message: error });

  if (await User.exists({ email: data.email })) {
    return res.status(409).json({ message: 'A user with that email already exists' });
  }

  const user = await User.create(data);
  res.status(201).json(user);
});

// Deletes only the user. Tasks that point at this user are deliberately left
// alone, so their userId becomes a dangling reference (populate returns null).
router.delete('/:id', requireAuth, async (req, res) => {
  const user = await User.findByIdAndDelete(req.params.id);
  if (!user) return res.status(404).json({ message: 'User not found' });
  res.json({ message: 'User deleted', id: user._id });
});

export default router;
