import express from 'express';

// All paths here are relative to where the router is mounted (/tasks in server.js).
const router = express.Router();

// Tasks: in-memory store, resets when the server restarts.
let tasks = [
  { id: 1, title: 'Learn Express', done: true },
  { id: 2, title: 'Build CRUD routes', done: false },
  { id: 3, title: 'Add proper status codes', done: false },
];

router.get('/', (req, res) => {
  res.json(tasks);
});

router.get('/:id', (req, res) => {
  const task = tasks.find((t) => t.id === Number(req.params.id));
  if (!task) return res.status(404).json({ error: 'Task not found' });
  res.status(200).json(task);
});

router.post('/', (req, res) => {
  const { title, done = false } = req.body ?? {};

  if (typeof title !== 'string' || title.trim() === '') {
    return res.status(400).json({ error: 'Title is required' });
  }
  if (typeof done !== 'boolean') {
    return res.status(400).json({ error: '"done" must be a boolean' });
  }

  const task = { id: Date.now(), title, done };
  tasks.push(task);
  res.status(201).json(task);
});

router.put('/:id', (req, res) => {
  const task = tasks.find((t) => t.id === Number(req.params.id));
  if (!task) return res.status(404).json({ error: 'Task not found' });

  const { title, done } = req.body ?? {};

  if (title !== undefined && (typeof title !== 'string' || title.trim() === '')) {
    return res.status(400).json({ error: 'Title is required' });
  }
  if (done !== undefined && typeof done !== 'boolean') {
    return res.status(400).json({ error: '"done" must be a boolean' });
  }

  if (title !== undefined) task.title = title;
  if (done !== undefined) task.done = done;
  res.status(200).json(task);
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  const task = tasks.find((t) => t.id === id);
  if (!task) return res.status(404).json({ error: 'Task not found' });

  tasks = tasks.filter((t) => t.id !== id);
  res.status(204).end();
});

export default router;
