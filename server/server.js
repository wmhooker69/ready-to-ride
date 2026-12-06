import { loadConfig } from './config/db.js';
import express from 'express';
import morgan from 'morgan';

// Logs when each request arrives, then passes it on to the next middleware.
function requestTimer(req, res, next) {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
}

const app = express();
app.use(morgan('dev'));
app.use(requestTimer);
app.use(express.json());
const { port: PORT } = loadConfig();

// In-memory storage: resets when the server restarts.
let message = 'hello';

app.get('/api/hello', (req, res) => {
  res.json({ message });
});

app.put('/api/hello', (req, res) => {
  const newMessage = req.body?.message;

  if (typeof newMessage !== 'string' || newMessage.trim() === '') {
    return res.status(400).json({ error: 'Body must include a non-empty "message" string' });
  }

  message = newMessage;
  res.json({ message });
});

// Tasks: in-memory store, resets when the server restarts.
let tasks = [
  { id: 1, title: 'Learn Express', done: true },
  { id: 2, title: 'Build CRUD routes', done: false },
  { id: 3, title: 'Add proper status codes', done: false },
];

app.get('/tasks', (req, res) => {
  res.json(tasks);
});

app.get('/tasks/:id', (req, res) => {
  const task = tasks.find((t) => t.id === Number(req.params.id));
  if (!task) return res.status(404).json({ error: 'Task not found' });
  res.status(200).json(task);
});

app.post('/tasks', (req, res) => {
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

app.put('/tasks/:id', (req, res) => {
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

app.delete('/tasks/:id', (req, res) => {
  const id = Number(req.params.id);
  const task = tasks.find((t) => t.id === id);
  if (!task) return res.status(404).json({ error: 'Task not found' });

  tasks = tasks.filter((t) => t.id !== id);
  res.status(204).end();
});

// 404 catch-all: runs only if no route above matched. Must come after all
// routes and before the error handler.
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Error handler: must come after all routes. Express recognizes it by its
// four arguments. Logs the full error on the server, but sends the caller
// only a generic message (never err.message or the stack trace).
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

// Express 5 calls this callback with an error if the server can't start.
app.listen(PORT, (error) => {
  if (error) {
    if (error.code === 'EADDRINUSE') {
      console.error(`Port ${PORT} is already in use. Stop the other server or set a different PORT in .env.`);
    } else {
      console.error('Server failed to start:', error);
    }
    process.exit(1);
  }

  console.log(`Server running at http://localhost:${PORT}`);
});
