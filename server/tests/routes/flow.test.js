import { jest } from '@jest/globals';
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../../app.js';
import Bike from '../../models/Bike.js';
import User from '../../models/User.js';
import { requestLogger, requestTimer } from '../../middleware/logger.js';

// The whole rider journey in one file, in the order a real rider meets it:
// sign up, log in, get turned away without a token, then create, read,
// update and delete a bike (the main resource). Plus a regression test for
// what the 2026-12-14 pen test caught.

let mongo;
process.env.JWT_SECRET = 'test-only-secret-not-used-anywhere-else';

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: 'flow-test' });
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

const RIDER = { email: 'flow@example.com', password: 'correct-horse-battery', displayName: 'Flow Rider' };
const BIKE = { type: 'motorcycle', make: 'Honda', model: 'Gold Wing Tour', year: 2022, odometer: 12500, nickname: 'Wing' };

describe('auth', () => {
  beforeAll(async () => {
    await User.deleteMany({});
  });

  test('signup creates a user, and stores a bcrypt hash, not the password', async () => {
    const res = await request(app).post('/api/auth/signup').send(RIDER).expect(201);

    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).toMatchObject({ email: RIDER.email, displayName: RIDER.displayName, role: 'user' });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|correct-horse/);

    const saved = await User.findOne({ email: RIDER.email }).lean();
    expect(saved).not.toBeNull();
    expect(saved.passwordHash).toMatch(/^\$2[aby]\$\d\d\$.{53}$/);
    expect(saved.passwordHash).not.toContain(RIDER.password);
  });

  test('login returns a token that opens a protected route', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: RIDER.email, password: RIDER.password }).expect(200);
    expect(res.body.token).toEqual(expect.any(String));

    const me = await request(app).get('/users/me').set('Authorization', `Bearer ${res.body.token}`).expect(200);
    expect(me.body.email).toBe(RIDER.email);
  });

  test('login with the wrong password gets no token', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: RIDER.email, password: 'not-the-password' }).expect(401);
    expect(res.body.token).toBeUndefined();
  });

  test('a protected route rejects a missing token, and the write creates nothing', async () => {
    await request(app).get('/api/bikes').expect(401);
    const res = await request(app).post('/api/bikes').send(BIKE).expect(401);
    expect(res.body.message).toEqual(expect.any(String));
    expect(await Bike.countDocuments()).toBe(0);
  });
});

describe('bikes: create, read, update, delete', () => {
  let auth;
  let bikeId;

  beforeAll(async () => {
    await User.deleteMany({});
    await Bike.deleteMany({});
    const res = await request(app).post('/api/auth/signup').send(RIDER).expect(201);
    auth = { Authorization: `Bearer ${res.body.token}` };
  });

  test('create', async () => {
    const res = await request(app).post('/api/bikes').set(auth).send(BIKE).expect(201);
    expect(res.body).toMatchObject(BIKE);
    bikeId = res.body._id;
    expect(await Bike.countDocuments()).toBe(1);
  });

  test('read: the list and the one bike', async () => {
    const list = await request(app).get('/api/bikes').set(auth).expect(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0]._id).toBe(bikeId);

    const one = await request(app).get(`/api/bikes/${bikeId}`).set(auth).expect(200);
    expect(one.body).toMatchObject(BIKE);
  });

  test('update, and the change is really saved', async () => {
    const res = await request(app).put(`/api/bikes/${bikeId}`).set(auth).send({ odometer: 13000, nickname: 'Big Wing' }).expect(200);
    expect(res.body).toMatchObject({ odometer: 13000, nickname: 'Big Wing', make: 'Honda' });

    const again = await request(app).get(`/api/bikes/${bikeId}`).set(auth).expect(200);
    expect(again.body).toMatchObject({ odometer: 13000, nickname: 'Big Wing' });
  });

  test('delete, and then it is gone', async () => {
    await request(app).delete(`/api/bikes/${bikeId}`).set(auth).expect(200);
    await request(app).get(`/api/bikes/${bikeId}`).set(auth).expect(404);
    expect(await Bike.countDocuments()).toBe(0);
  });
});

// ---- Regression: pen test, 2026-12-14 ------------------------------------------
// The request log (morgan 'dev') wrote the full URL to the Render logs, so the
// token in every unsubscribe link (/api/email/unsubscribe?u=<id>&t=<token>)
// ended up there too. These tests fail if the query string, or anything from a
// request body, ever comes back into a log line.
describe('regression: request logs never contain query strings or request bodies', () => {
  const SECRET = 'pen-test-secret-token-123';

  // A small app with the same loggers app.js uses in production.
  async function logLines(send) {
    const lines = [];
    const printed = jest.spyOn(console, 'log').mockImplementation((line) => lines.push(String(line)));
    try {
      const logged = express();
      logged.use(requestLogger({ stream: { write: (line) => lines.push(line.trim()) } }));
      logged.use(requestTimer);
      logged.use(express.json());
      logged.all('/{*path}', (req, res) => res.json({ ok: true }));
      await send(request(logged));
      await new Promise((resolve) => setTimeout(resolve, 20)); // morgan writes when the response finishes
    } finally {
      printed.mockRestore();
    }
    return lines;
  }

  test('an unsubscribe link logs its path, not its token', async () => {
    const lines = await logLines((agent) => agent.get(`/api/email/unsubscribe?u=6b1c2cd45b83549c340c3888&t=${SECRET}`));

    expect(lines.length).toBeGreaterThanOrEqual(2); // morgan's line and requestTimer's line
    expect(lines.some((line) => line.includes('GET /api/email/unsubscribe'))).toBe(true);
    for (const line of lines) {
      expect(line).not.toContain(SECRET);
      expect(line).not.toContain('?');
    }
  });

  test('a login logs no email, password or token from the body', async () => {
    const lines = await logLines((agent) =>
      agent.post('/api/auth/login?token=' + SECRET).send({ email: 'flow@example.com', password: SECRET })
    );

    expect(lines.some((line) => line.includes('POST /api/auth/login'))).toBe(true);
    for (const line of lines) {
      expect(line).not.toContain(SECRET);
      expect(line).not.toContain('flow@example.com');
    }
  });
});
