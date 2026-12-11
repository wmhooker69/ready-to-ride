import net from 'node:net';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../../app.js';
import { REASONS, classifyError, connectDB, getDbStatus, resetDbStatus } from '../../config/db.js';

// Never touches the real database: fake addresses, and a throwaway MongoDB
// started on a chosen port for the retry test.

const realError = console.error;
const realLog = console.log;
let logged;
beforeEach(() => {
  logged = [];
  console.error = (...args) => logged.push(args.join(' '));
  console.log = (...args) => logged.push(args.join(' '));
  resetDbStatus();
});
afterEach(async () => {
  console.error = realError;
  console.log = realLog;
  resetDbStatus();
  await mongoose.disconnect();
});

// A port with nothing listening on it.
const freePort = () =>
  new Promise((resolve) => {
    const server = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

const waitFor = async (check, ms = 20_000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
};

describe('classifyError: the real errors seen from Atlas and the driver', () => {
  test.each([
    ['wrong password (Atlas)', Object.assign(new Error('bad auth : authentication failed'), { name: 'MongoServerError', code: 8000 }), 'wrong-password'],
    ['wrong password (plain MongoDB)', Object.assign(new Error('Authentication failed.'), { name: 'MongoServerError', code: 18 }), 'wrong-password'],
    ['mistyped cluster', Object.assign(new Error('querySrv ENOTFOUND _mongodb._tcp.cluster0.nosuch.mongodb.net'), { code: 'ENOTFOUND' }), 'bad-address'],
    ['not a URI / quoted', Object.assign(new Error('Invalid scheme, expected connection string to start with "mongodb://"'), { name: 'MongoParseError' }), 'bad-address'],
    ['Atlas IP access list', Object.assign(new Error("Could not connect to any servers in your MongoDB Atlas cluster. One common reason is that you're trying to access the database from an IP that isn't whitelisted."), { name: 'MongooseServerSelectionError' }), 'blocked-by-atlas'],
    ['nothing answering', Object.assign(new Error('Server selection timed out after 4000 ms'), { name: 'MongooseServerSelectionError' }), 'unreachable'],
    ['connection refused', new Error('connect ECONNREFUSED 127.0.0.1:1'), 'unreachable'],
    ['anything else', new Error('something odd'), 'unknown'],
  ])('%s -> %s', (label, error, expected) => {
    expect(classifyError(error)).toBe(expected);
  });

  test('every reason has a hint, and no hint contains an address', () => {
    for (const hint of Object.values(REASONS)) {
      expect(hint).toEqual(expect.any(String));
      expect(hint).not.toMatch(/mongodb(\+srv)?:\/\//);
    }
  });
});

describe('connectDB', () => {
  test('no MONGODB_URI: reason not-configured, no retry, /health says so', async () => {
    await connectDB({ uri: '' });
    expect(getDbStatus()).toEqual({ reason: 'not-configured', attempts: 0, retrying: false });

    const res = await request(app).get('/health');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      status: 'error',
      database: 'disconnected',
      reason: 'not-configured',
      hint: REASONS['not-configured'],
      retrying: false,
      attempts: 0,
      uptime: expect.any(Number),
    });
  });

  test('a malformed MONGODB_URI is not retried, and the log never shows it', async () => {
    const secret = '"mongodb+srv://someone:hunter2-secret@cluster0.example.mongodb.net/"';
    await connectDB({ uri: secret, retryDelaysMs: [50] });
    expect(getDbStatus()).toEqual({ reason: 'bad-address', attempts: 1, retrying: false });
    await new Promise((r) => setTimeout(r, 200));
    expect(getDbStatus().attempts).toBe(1); // no second attempt
    expect(logged.join('\n')).not.toContain('hunter2-secret');
    expect(logged.join('\n')).toMatch(/Not retrying/);

    const res = await request(app).get('/health');
    expect(JSON.stringify(res.body)).not.toContain('hunter2');
  });

  test('keeps retrying until the database is there, then /health is 200', async () => {
    const port = await freePort();
    // Nothing listens yet: the first attempt fails, and a retry is scheduled.
    await connectDB({ uri: `mongodb://127.0.0.1:${port}/`, retryDelaysMs: [300], serverSelectionTimeoutMS: 500, dbName: 'db-retry-test' });
    expect(getDbStatus()).toMatchObject({ reason: 'unreachable', retrying: true, attempts: 1 });

    const down = await request(app).get('/health');
    expect(down.status).toBe(503);
    expect(down.body).toMatchObject({ reason: 'unreachable', retrying: true, hint: REASONS.unreachable });
    expect(logged.join('\n')).toMatch(/Trying again in 0s/);

    // The database comes up on that port; a later retry should connect.
    const mongo = await MongoMemoryServer.create({ instance: { port, ip: '127.0.0.1' } });
    try {
      expect(await waitFor(() => mongoose.connection.readyState === 1)).toBe(true);
      expect(getDbStatus()).toMatchObject({ reason: null, retrying: false });
      expect(getDbStatus().attempts).toBeGreaterThan(1);

      const up = await request(app).get('/health');
      expect(up.status).toBe(200);
      expect(up.body).toEqual({ status: 'ok', database: 'connected', uptime: expect.any(Number) });
    } finally {
      await mongoose.disconnect();
      await mongo.stop();
    }
  }, 120_000);

  test('the wait between retries grows, then stays at the last delay', async () => {
    const port = await freePort();
    const delays = [];
    const realSetTimeout = globalThis.setTimeout;
    globalThis.setTimeout = (fn, ms, ...rest) => {
      if (ms >= 1000) delays.push(ms); // the retry timer; the driver's own short timers are left alone
      return realSetTimeout(fn, ms >= 1000 ? 0 : ms, ...rest);
    };
    try {
      await connectDB({ uri: `mongodb://127.0.0.1:${port}/`, retryDelaysMs: [1000, 2000, 4000], serverSelectionTimeoutMS: 300 });
      await waitFor(() => delays.length >= 5, 30_000);
    } finally {
      globalThis.setTimeout = realSetTimeout;
      resetDbStatus();
    }
    expect(delays.slice(0, 5)).toEqual([1000, 2000, 4000, 4000, 4000]);
  }, 60_000);
});
