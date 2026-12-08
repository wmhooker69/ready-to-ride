import express from 'express';
import Task from '../models/Task.js';

// All paths here are relative to where the router is mounted (/tasks in server.js).
const router = express.Router();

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

  // Validate title before touching the database; stop at the first problem.
  if (title === undefined || title === null) {
    return res.status(400).json({ error: 'Title is required' });
  }
  if (typeof title !== 'string') {
    return res.status(400).json({ error: 'Title must be a string' });
  }
  const trimmedTitle = title.trim();
  if (trimmedTitle.length < 1) {
    return res.status(400).json({ error: 'Title cannot be empty' });
  }
  if (trimmedTitle.length > 200) {
    return res.status(400).json({ error: 'Title must be 200 characters or fewer' });
  }
  if (typeof done !== 'boolean') {
    return res.status(400).json({ error: '"done" must be a boolean' });
  }

  const task = await Task.create(req.body);
  res.status(201).json(task);
});

router.put('/:id', async (req, res) => {
  const { title, done } = req.body ?? {};

  if (title !== undefined && (typeof title !== 'string' || title.trim() === '')) {
    return res.status(400).json({ error: 'Title is required' });
  }
  if (done !== undefined && typeof done !== 'boolean') {
    return res.status(400).json({ error: '"done" must be a boolean' });
  }

  const task = await Task.findByIdAndUpdate(req.params.id, req.body, { new: true });
  if (!task) return res.status(404).json({ error: 'Task not found' });
  res.status(200).json(task);
});

router.delete('/:id', async (req, res) => {
  const task = await Task.findByIdAndDelete(req.params.id);
  if (!task) return res.status(404).json({ error: 'Task not found' });
  res.status(200).json({ message: 'Task deleted', id: task._id });
});

export default router;
