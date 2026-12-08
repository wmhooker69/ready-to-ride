import express from 'express';
import Task from '../models/Task.js';

// All paths here are relative to where the router is mounted (/tasks in server.js).
const router = express.Router();

// Checks a title and returns an error message, or null if it is valid.
// Used by both POST and PUT so create and update follow the same rules.
function validateTitle(title) {
  if (title === undefined || title === null) return 'Title is required';
  if (typeof title !== 'string') return 'Title must be a string';
  const trimmed = title.trim();
  if (trimmed.length < 1) return 'Title cannot be empty';
  if (trimmed.length > 200) return 'Title must be 200 characters or fewer';
  return null;
}

router.get('/', async (req, res) => {
  const tasks = await Task.find();
  res.json(tasks);
});

router.get('/:id', async (req, res) => {
  const task = await Task.findById(req.params.id);
  if (!task) return res.status(404).json({ error: 'Task not found' });
  res.status(200).json(task);
});

router.post('/', async (req, res) => {
  const { title, done = false } = req.body ?? {};

  // Validate before touching the database.
  const titleError = validateTitle(title);
  if (titleError) return res.status(400).json({ error: titleError });
  if (typeof done !== 'boolean') {
    return res.status(400).json({ error: '"done" must be a boolean' });
  }

  const task = await Task.create(req.body);
  res.status(201).json(task);
});

router.put('/:id', async (req, res) => {
  const { title, done } = req.body ?? {};

  // Title is optional on update (you can change just "done"), but if it is
  // sent it must pass the same checks as on create.
  if (title !== undefined) {
    const titleError = validateTitle(title);
    if (titleError) return res.status(400).json({ error: titleError });
  }
  if (done !== undefined && typeof done !== 'boolean') {
    return res.status(400).json({ error: '"done" must be a boolean' });
  }

  const task = await Task.findByIdAndUpdate(req.params.id, req.body, {
    new: true,
    runValidators: true, // apply the schema's rules (maxlength, enum) on updates too
  });
  if (!task) return res.status(404).json({ error: 'Task not found' });
  res.status(200).json(task);
});

router.delete('/:id', async (req, res) => {
  const task = await Task.findByIdAndDelete(req.params.id);
  if (!task) return res.status(404).json({ error: 'Task not found' });
  res.status(200).json({ message: 'Task deleted', id: task._id });
});

export default router;
