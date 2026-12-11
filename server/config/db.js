// Loads .env into process.env as soon as this file is imported.
// server.js imports this file first, so every later import sees the values.
import 'dotenv/config';
import mongoose from 'mongoose';

// Returns the app's settings, read from the environment with defaults.
export function loadConfig() {
  return {
    port: process.env.PORT || 4000,
    mongoUri: process.env.MONGODB_URI,
  };
}

// ---- Why the database isn't connected --------------------------------------
// GET /health reports one of these words, so a problem on a host like Render
// can be diagnosed without its logs. They never include the address or the
// password.
export const REASONS = {
  'not-configured': 'MONGODB_URI is not set on the server.',
  'bad-address': 'MONGODB_URI is not a valid MongoDB address (check for quotes, spaces or a typo).',
  'wrong-password': 'MongoDB refused the username or password in MONGODB_URI.',
  'blocked-by-atlas': "MongoDB Atlas refused this server's IP address. Allow it under Network Access (0.0.0.0/0 for Render).",
  unreachable: 'The database server could not be reached.',
  unknown: 'The database connection failed; see the server log.',
};

// Turns a connection error into one of the REASONS keys. Based on the errors
// the MongoDB driver actually gives (checked against Atlas).
export function classifyError(error) {
  const message = String(error?.message ?? '');
  if (error?.name === 'MongoParseError') return 'bad-address';
  if (/ENOTFOUND|querySrv|ENODATA|EBADNAME/.test(`${error?.code} ${message}`)) return 'bad-address';
  if (error?.code === 8000 || error?.code === 18 || /auth(entication)? failed/i.test(message)) return 'wrong-password';
  if (/whitelist|IP access list|isn't allowed|not allowed to access/i.test(message)) return 'blocked-by-atlas';
  if (/ServerSelection/.test(error?.name ?? '') || /ECONNREFUSED|ETIMEDOUT|EHOSTUNREACH|timed out/i.test(message)) return 'unreachable';
  return 'unknown';
}

// ---- Connecting, with retries -------------------------------------------------
// The first attempt starts when the server starts. If it fails, it tries again
// after 5s, 10s, 20s, 40s, then every 60s, so a database that comes back (or
// an Atlas setting fixed after the deploy) is picked up without a restart.
// Not retried: a missing or malformed MONGODB_URI, since only a restart with a
// new value can fix those.
const DEFAULT_RETRY_DELAYS_MS = [5_000, 10_000, 20_000, 40_000, 60_000];

const status = { reason: null, attempts: 0, retrying: false };
let retryTimer = null;
let generation = 0; // bumped by resetDbStatus, so an attempt already under way stops after it

// What /health shows: the last failure's reason (null when none), the number
// of attempts so far, and whether another attempt is scheduled.
export function getDbStatus() {
  return { ...status };
}

// For tests: cancel a scheduled retry and forget the last failure.
export function resetDbStatus() {
  generation += 1;
  clearTimeout(retryTimer);
  retryTimer = null;
  Object.assign(status, { reason: null, attempts: 0, retrying: false });
}

// Connects to MongoDB using MONGODB_URI from .env (or `uri`). Never throws:
// the server keeps running and /health says what's wrong.
// Options are for tests: retryDelaysMs, serverSelectionTimeoutMS, dbName.
export async function connectDB({
  uri = loadConfig().mongoUri,
  retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
  serverSelectionTimeoutMS = 5000,
  dbName = 'first-server',
} = {}) {
  if (!uri) {
    status.reason = 'not-configured';
    status.retrying = false;
    console.error('MONGODB_URI is not set in .env; skipping database connection.');
    return;
  }

  const myGeneration = generation;
  const attempt = async () => {
    retryTimer = null;
    status.attempts += 1;
    try {
      await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS });
      Object.assign(status, { reason: null, retrying: false });
      console.log(`MongoDB connected: ${mongoose.connection.host}/${mongoose.connection.name}`);
    } catch (error) {
      if (myGeneration !== generation) return; // reset while this attempt was running
      const reason = classifyError(error);
      // Only a restart with a corrected MONGODB_URI can fix a malformed one.
      const retry = error?.name !== 'MongoParseError';
      Object.assign(status, { reason, retrying: retry });
      // The driver's message never contains the password, but strip any
      // address anyway before logging.
      const detail = String(error?.message ?? error).replace(/mongodb(\+srv)?:\/\/\S+/g, '<MONGODB_URI>');
      if (!retry) {
        console.error(`MongoDB connection failed (${reason}): ${detail}. Not retrying: fix MONGODB_URI and restart.`);
        return;
      }
      const delay = retryDelaysMs[Math.min(status.attempts - 1, retryDelaysMs.length - 1)];
      console.error(`MongoDB connection failed (${reason}): ${detail}. Trying again in ${Math.round(delay / 1000)}s.`);
      retryTimer = setTimeout(attempt, delay);
      retryTimer.unref?.(); // a pending retry never keeps the process alive on its own
    }
  };

  await attempt();
}
