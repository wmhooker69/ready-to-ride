import express from 'express';
import mongoose from 'mongoose';

// Health check. Mounted at /health in app.js. Public (no login), so
// hosting platforms and uptime monitors can call it.
const router = express.Router();

// Mongoose's connection.readyState numbers, as words.
const DB_STATES = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

// GET /health
// 200 { status: 'ok', database: 'connected', uptime } when the API can reach
// MongoDB; 503 { status: 'error', database: '<state>' } when it can't, so a
// monitor knows the API is up but can't serve data.
router.get('/', (req, res) => {
  const database = DB_STATES[mongoose.connection.readyState] ?? 'unknown';
  const healthy = database === 'connected';

  res.status(healthy ? 200 : 503).json({
    status: healthy ? 'ok' : 'error',
    database,
    uptime: Math.round(process.uptime()), // seconds since the server started
  });
});

export default router;
