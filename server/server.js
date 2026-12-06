import { loadConfig } from './config/db.js';
import express from 'express';
import morgan from 'morgan';
import { requestTimer } from './middleware/logger.js';
import { errorHandler } from './middleware/errorHandler.js';
import tasksRouter from './routes/tasks.js';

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

// Tasks routes (see routes/tasks.js).
app.use('/tasks', tasksRouter);

// 404 catch-all: runs only if no route above matched. Must come after all
// routes and before the error handler.
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Error handler: must come after all routes (see middleware/errorHandler.js).
app.use(errorHandler);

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
