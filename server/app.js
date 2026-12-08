import express from 'express';
import morgan from 'morgan';
import { requestTimer } from './middleware/logger.js';
import { errorHandler } from './middleware/errorHandler.js';
import helloRouter from './routes/hello.js';
import tasksRouter from './routes/tasks.js';
import usersRouter from './routes/users.js';
import authRouter from './routes/auth.js';

// Builds the Express app without connecting to a database or listening on a
// port. server.js does those for real; tests import this file directly so
// Supertest can send requests without starting a server.
const app = express();

// Skip request logging during tests so Jest output stays readable.
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
  app.use(requestTimer);
}
app.use(express.json());

// Hello routes (see routes/hello.js).
app.use('/api/hello', helloRouter);

// Tasks routes (see routes/tasks.js).
app.use('/tasks', tasksRouter);

// Users routes (see routes/users.js). Tasks reference users by userId.
app.use('/users', usersRouter);

// Auth routes (see routes/auth.js): POST /signup.
app.use(authRouter);

// 404 catch-all: runs only if no route above matched. Must come after all
// routes and before the error handler.
app.use((req, res) => {
  res.status(404).json({ error: `No endpoint matches ${req.method} ${req.path}` });
});

// Error handler: must come after all routes (see middleware/errorHandler.js).
app.use(errorHandler);

export default app;
