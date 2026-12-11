import express from 'express';
import mongoose from 'mongoose';
import { REASONS, getDbStatus } from '../config/db.js';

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
// MongoDB; 503 { status: 'error', database: '<state>', reason, hint, retrying,
// attempts, uptime } when it can't, so a monitor knows the API is up but
// can't serve data, and why. reason is one word from REASONS in
// config/db.js; neither it nor hint ever contains the address or password.
router.get('/', (req, res) => {
  const database = DB_STATES[mongoose.connection.readyState] ?? 'unknown';
  const healthy = database === 'connected';

  const uptime = Math.round(process.uptime()); // seconds since the server started

  if (healthy) return res.json({ status: 'ok', database, uptime });

  const { reason, retrying, attempts } = getDbStatus();
  const body = { status: 'error', database };
  if (reason) Object.assign(body, { reason, hint: REASONS[reason], retrying, attempts });
  return res.status(503).json({ ...body, uptime });
});

export default router;
