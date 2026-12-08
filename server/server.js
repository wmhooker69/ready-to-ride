import { loadConfig, connectDB } from './config/db.js';
import express from 'express';
import morgan from 'morgan';
import { requestTimer } from './middleware/logger.js';
import { errorHandler } from './middleware/errorHandler.js';
import helloRouter from './routes/hello.js';
import tasksRouter from './routes/tasks.js';
import usersRouter from './routes/users.js';

const app = express();
app.use(morgan('dev'));
app.use(requestTimer);
app.use(express.json());
const { port: PORT } = loadConfig();
connectDB();

// Hello routes (see routes/hello.js).
app.use('/api/hello', helloRouter);

// Tasks routes (see routes/tasks.js).
app.use('/tasks', tasksRouter);

// Users routes (see routes/users.js). Tasks reference users by userId.
app.use('/users', usersRouter);

// 404 catch-all: runs only if no route above matched. Must come after all
// routes and before the error handler.
app.use((req, res) => {
  res.status(404).json({ error: `No endpoint matches ${req.method} ${req.path}` });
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
