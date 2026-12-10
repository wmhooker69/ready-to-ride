import express from 'express';
import mongoose from 'mongoose';
import Task from '../models/Task.js';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';

// All paths here are relative to where the router is mounted (/tasks in server.js).
const router = express.Router();

// Every field a caller may send, and its rule. Anything else in the body
// (including _id, createdAt, updatedAt, __v) is rejected, not silently dropped,
// so the caller always knows exactly what was saved.
const PRIORITIES = ['low', 'medium', 'high'];
const ALLOWED_FIELDS = ['title', 'description', 'done', 'priority', 'userId'];

// User fields shown when a task's userId is populated.
const USER_FIELDS = 'displayName email';

// Fields GET /tasks can be sorted by.
const SORT_FIELDS = ['title', 'done', 'priority', 'createdAt', 'updatedAt'];

// Checks a task body. Returns { error } on the first problem, or { data }
// holding only the allowed fields. With partial: true (updates) every field
// is optional, but any field that is sent must still pass its rule.
function validateTask(body, { partial = false } = {}) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Request body must be a JSON object, for example { "title": "Buy milk" }' };
  }

  const unknown = Object.keys(body).filter((key) => !ALLOWED_FIELDS.includes(key));
  if (unknown.length > 0) {
    const label = unknown.length === 1 ? 'Unknown field' : 'Unknown fields';
    return { error: `${label}: ${unknown.join(', ')}. Allowed fields are title, description, done, priority, and userId.` };
  }

  const { title, description, done, priority, userId } = body;
  const data = {};

  // title: required on create; string, 1-200 characters after trimming.
  if (title !== undefined || !partial) {
    if (title === undefined || title === null) return { error: 'Title is required' };
    if (typeof title !== 'string') return { error: 'Title must be text' };
    const trimmed = title.trim();
    if (trimmed.length < 1) return { error: 'Title cannot be blank' };
    if (trimmed.length > 200) return { error: 'Title must be 200 characters or fewer' };
    data.title = trimmed;
  }

  // description: optional; string, up to 1000 characters after trimming.
  if (description !== undefined) {
    if (typeof description !== 'string') return { error: 'Description must be text' };
    const trimmed = description.trim();
    if (trimmed.length > 1000) return { error: 'Description must be 1000 characters or fewer' };
    data.description = trimmed;
  }

  // done: optional; must be a real boolean. "yes", "true", 1, 5 and null are
  // rejected rather than guessed at.
  if (done !== undefined) {
    if (typeof done !== 'boolean') return { error: 'Done must be true or false (not in quotes)' };
    data.done = done;
  }

  // priority: optional; one of low, medium, high.
  if (priority !== undefined) {
    if (!PRIORITIES.includes(priority)) return { error: 'Priority must be "low", "medium", or "high" (lowercase)' };
    data.priority = priority;
  }

  // userId: optional; a user's id as text, or null to remove the owner.
  // Whether that user exists is checked in the route (it needs the database).
  if (userId !== undefined) {
    if (userId !== null && (typeof userId !== 'string' || !mongoose.isValidObjectId(userId))) {
      return { error: 'userId must be a user\'s id (24 characters, from POST /users) or null' };
    }
    data.userId = userId;
  }

  if (partial && Object.keys(data).length === 0) {
    return { error: 'Nothing to update. Send at least one of: title, description, done, priority, or userId.' };
  }

  return { data };
}

// Returns an error message if data.userId names a user that doesn't exist.
// Loads the task in the URL and checks it belongs to the logged-in user.
// Sends 404 if there is no such task, or 403 if someone else owns it (tasks
// with no owner belong to nobody), and returns null; the route should then
// stop. Otherwise returns the task. `action` finishes the 403 message.
async function findOwnedTask(req, res, action) {
  const task = await Task.findById(req.params.id);
  if (!task) {
    res.status(404).json({ message: 'Task not found' });
    return null;
  }
  if (task.userId?.toString() !== req.userId) {
    res.status(403).json({ message: `You do not have permission to ${action} this task.` });
    return null;
  }
  return task;
}

// Every /:id route: reject ids that can't be a MongoDB id before querying,
// so /tasks/abc gets a clear 400 instead of a database cast error.
router.param('id', (req, res, next, id) => {
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ message: 'Task id is not valid' });
  }
  next();
});

// Tasks are personal to-do items, not a public catalogue, so reading them
// needs a login token just like changing them does.
router.get('/', requireAuth, async (req, res) => {
  // Build the filter from the query string, e.g. /tasks?done=true.
  // Query values always arrive as strings, so "true"/"false" are converted to
  // real booleans. Anything else is rejected rather than guessed at.
  // Only ever the logged-in user's own tasks. The id comes from the verified
  // token, so the caller can't ask for anyone else's.
  const filter = { userId: req.userId };
  if (req.query.done !== undefined) {
    if (req.query.done !== 'true' && req.query.done !== 'false') {
      return res.status(400).json({ message: 'The done filter must be true or false, for example /tasks?done=true' });
    }
    filter.done = req.query.done === 'true';
  }

  // The old ?userId= filter would now let a caller ask for someone else's
  // tasks, so it is refused rather than silently ignored.
  if (req.query.userId !== undefined) {
    return res.status(400).json({ message: 'The task list only shows your own tasks, so a userId filter is not accepted.' });
  }

  // Sort from the query string, e.g. /tasks?sort=title or ?sort=-createdAt
  // (a leading - means descending). Only known fields are allowed, so callers
  // can't sort on internal fields or send something Mongoose can't use.
  // With no sort given, newest tasks come first.
  const sort = req.query.sort ?? '-createdAt';
  if (typeof sort !== 'string' || !SORT_FIELDS.includes(sort.replace(/^-/, ''))) {
    return res.status(400).json({
      message: `Sort must be one of ${SORT_FIELDS.join(', ')}, optionally starting with - for descending, for example /tasks?sort=-createdAt`,
    });
  }

  // Pagination from the query string, e.g. /tasks?page=2&limit=10.
  // Missing or invalid values (not a number, or below 1) fall back to page 1
  // and 20 per page. The limit is capped at 100 so a caller can't request
  // the whole collection in one go.
  const parsedPage = parseInt(req.query.page, 10);
  const parsedLimit = parseInt(req.query.limit, 10);
  const page = parsedPage >= 1 ? parsedPage : 1;
  const limit = parsedLimit >= 1 ? Math.min(parsedLimit, 100) : 20;
  const skip = (page - 1) * limit;

  // _id breaks ties (e.g. many tasks with done: false), so the order is the
  // same on every request and pages never repeat or skip a task.
  // populate swaps each userId for { _id, displayName, email }; if that user was
  // deleted, userId comes back as null.
  const tasks = await Task.find(filter)
    .sort(`${sort} _id`)
    .skip(skip)
    .limit(limit)
    .populate('userId', USER_FIELDS);
  res.json(tasks);
});

router.get('/:id', requireAuth, async (req, res) => {
  // Ownership is checked before populate replaces userId with the user document.
  const task = await findOwnedTask(req, res, 'view');
  if (!task) return;

  await task.populate('userId', USER_FIELDS);
  res.status(200).json(task);
});

// Creating a task requires a login token; requireAuth runs first.
router.post('/', requireAuth, async (req, res) => {
  // The owner comes from the verified token, never from the request, so
  // nobody can create a task in someone else's name.
  if (req.body && typeof req.body === 'object' && 'userId' in req.body) {
    return res.status(400).json({ message: 'Do not send userId when creating a task. The task is saved under the account you are logged in as.' });
  }

  // Validate before touching the database; only checked fields are saved.
  const { error, data } = validateTask(req.body);
  if (error) return res.status(400).json({ message: error });

  // The token can outlive the account (it stays valid for up to 7 days).
  if (!(await User.exists({ _id: req.userId }))) {
    return res.status(401).json({ message: 'Your account no longer exists. Please sign up again.' });
  }

  const task = await Task.create({ ...data, userId: req.userId });
  res.status(201).json(task);
});

// Updating a task requires a login token; requireAuth runs first.
router.put('/:id', requireAuth, async (req, res) => {
  // Only the owner gets past this point; everyone else gets 404 or 403
  // before their body is even looked at.
  const task = await findOwnedTask(req, res, 'change');
  if (!task) return;

  // The owner can't be changed, or a task could be pushed onto someone
  // else's list.
  if (req.body && typeof req.body === 'object' && 'userId' in req.body) {
    return res.status(400).json({ message: 'A task\'s owner cannot be changed, so do not send userId.' });
  }

  // Same rules as create, but every field is optional.
  const { error, data } = validateTask(req.body, { partial: true });
  if (error) return res.status(400).json({ message: error });

  // save() runs the schema's rules (maxlength, enum) and updates updatedAt.
  task.set(data);
  await task.save();
  res.status(200).json(task);
});

// Deleting a task requires a login token; requireAuth runs first.
router.delete('/:id', requireAuth, async (req, res) => {
  const task = await findOwnedTask(req, res, 'delete');
  if (!task) return;

  await task.deleteOne();
  res.status(200).json({ message: 'Task deleted', id: task._id });
});

export default router;
