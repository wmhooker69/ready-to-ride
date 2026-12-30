import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { requestLogger, requestTimer } from './middleware/logger.js';
import { errorHandler } from './middleware/errorHandler.js';
import healthRouter from './routes/health.js';
import tasksRouter from './routes/tasks.js';
import usersRouter from './routes/users.js';
import authRouter from './routes/auth.js';
import weatherRouter from './routes/weather.js';
import bikesRouter from './routes/bikes.js';
import serviceRecordsRouter from './routes/serviceRecords.js';
import maintenanceTasksRouter from './routes/maintenanceTasks.js';
import documentsRouter from './routes/documents.js';
import recallsRouter from './routes/recalls.js';
import vehiclesRouter from './routes/vehicles.js';
import jobsRouter from './routes/jobs.js';
import emailRouter from './routes/email.js';
import notificationsRouter from './routes/notifications.js';
import eventsRouter from './routes/events.js';
import askRouter from './routes/ask.js';
import { HttpError } from './utils/httpError.js';
import { clientOrigins } from './config/clientOrigins.js';

// Builds the Express app without connecting to a database or listening on a
// port. server.js does those for real; tests import this file directly so
// Supertest can send requests without starting a server.
const app = express();

// CORS goes first, so browser preflight (OPTIONS) requests are answered
// before logging, body parsing, auth or the 404 handler can get to them.
// Only the frontend's own origin(s) may call this API from a browser: never a
// wildcard. CLIENT_URL sets them (comma-separated; see config/clientOrigins.js);
// without it, the Vite dev client (http://localhost:5173) is allowed.
const CLIENT_ORIGINS = clientOrigins();
// Don't announce what the server runs on (Express adds "X-Powered-By: Express").
app.disable('x-powered-by');

app.use(cors({ origin: CLIENT_ORIGINS }));

// Skip request logging during tests so Jest output stays readable.
if (process.env.NODE_ENV !== 'test') {
  // Path only, never the query string or body (see middleware/logger.js).
  app.use(requestLogger());
  app.use(requestTimer);
}
app.use(express.json());

// Health check (see routes/health.js): GET /health, no login needed.
// The bare address: say what this is and where to go, instead of a 404.
app.get('/', (req, res) => {
  res.json({
    name: 'RideReady API',
    status: 'ok',
    message: 'This is the RideReady server. The app itself is at the website below.',
    website: CLIENT_ORIGINS[0],
    health: '/health',
    docs: 'https://github.com/wmhooker69/ready-to-ride/blob/main/server/README.md',
  });
});

app.use('/health', healthRouter);

// Tasks routes (see routes/tasks.js).
app.use('/tasks', tasksRouter);

// Users routes (see routes/users.js): /users/me for your own account; listing
// and deleting other accounts is for admins only.
app.use('/users', usersRouter);

// Auth routes (see routes/auth.js): POST /api/auth/signup and /api/auth/login.
app.use('/api/auth', authRouter);

// Weather routes (see routes/weather.js): GET /api/weather?city=...
app.use('/api/weather', weatherRouter);

// Bike routes (see routes/bikes.js): the logged-in user's own bikes,
// GET/POST /api/bikes and GET/PUT/DELETE /api/bikes/:id.
// A rider's own service records for one bike (see routes/serviceRecords.js).
app.use('/api/bikes/:bikeId/services', serviceRecordsRouter);

// A bike's maintenance schedule (see routes/maintenanceTasks.js).
app.use('/api/bikes/:bikeId/tasks', maintenanceTasksRouter);

// Registration, insurance and other papers that expire (see routes/documents.js).
app.use('/api/documents', documentsRouter);

app.use('/api/bikes', bikesRouter);

// Recall routes (see routes/recalls.js): GET /api/recalls/:bikeId looks up
// NHTSA safety recalls for one of the logged-in user's bikes.
app.use('/api/recalls', recallsRouter);

// Makes and models for the drop-downs, and sample service records for each
// (see routes/vehicles.js). No login needed.
app.use('/api/vehicles', vehiclesRouter);

// Scheduled jobs (see routes/jobs.js): need the x-job-secret header.
app.use('/api/jobs', jobsRouter);

// Unsubscribe links from emails (see routes/email.js). No login.
app.use('/api/email', emailRouter);

// The rider's in-app notifications, for the bell (see routes/notifications.js).
app.use('/api/notifications', notificationsRouter);

// Local events riders post for each other (see routes/events.js).
app.use('/api/events', eventsRouter);

// Questions answered from RideReady's own documents (see routes/ask.js).
app.use('/api/ask', askRouter);


// 404 catch-all: runs only if no route above matched. Must come after all
// routes and before the error handler.
app.use((req, res, next) => {
  next(new HttpError(404, `No endpoint matches ${req.method} ${req.path}`));
});

// Central error handler: must come after all routes. Every error reply is
// { message } (see middleware/errorHandler.js).
app.use(errorHandler);

export default app;
