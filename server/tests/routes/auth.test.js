import mongoose from 'mongoose';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../../app.js';
import User from '../../models/User.js';
import Task from '../../models/Task.js';

// Tests run against a throwaway MongoDB that lives in memory for this run
// only. It never reads MONGODB_URI, so your real data can't be touched.
let mongo;

// A secret just for tests, so they don't depend on the one in .env.
// Routes read process.env.JWT_SECRET on every request, so setting it here
// (after the imports) is early enough.
process.env.JWT_SECRET = 'test-only-secret-not-used-anywhere-else';

// The first run downloads a MongoDB binary (about 100 MB, cached after that),
// so this setup gets 2 minutes instead of Jest's default 5 seconds.
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: 'first-server-test' });
}, 120_000);

// Clear every collection between tests so each test starts empty.
afterEach(async () => {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

const PASSWORD = 'correct-horse-battery';

// Signs a user up through the real route, logs them in, and returns
// { id, token } for sending as "Authorization: Bearer <token>".
async function signUpAndLogIn(email, name = 'Test User') {
  await request(app).post('/signup').send({ email, password: PASSWORD, displayName: name }).expect(201);
  const res = await request(app).post('/login').send({ email, password: PASSWORD }).expect(200);
  return { id: res.body.user.id, token: res.body.token };
}

describe('POST /signup', () => {
  it('creates a user and stores a bcrypt hash, not the plain password', async () => {
    const res = await request(app)
      .post('/signup')
      .send({ email: 'ada@example.com', password: PASSWORD, displayName: 'Ada' });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: expect.any(String), email: 'ada@example.com', displayName: 'Ada' });
    expect(res.body.passwordHash).toBeUndefined();
    expect(res.body.password).toBeUndefined();

    // Look at what was actually saved, not just what the route said.
    const saved = await User.findById(res.body.id);
    expect(saved).not.toBeNull();
    expect(saved.passwordHash).not.toBe(PASSWORD);
    expect(saved.passwordHash).toMatch(/^\$2[aby]\$10\$/); // bcrypt, cost factor 10
    expect(await bcrypt.compare(PASSWORD, saved.passwordHash)).toBe(true);
  });
});

describe('POST /login', () => {
  it('returns 200 and a token for the right email and password', async () => {
    await request(app).post('/signup').send({ email: 'ada@example.com', password: PASSWORD, displayName: 'Ada' });

    const res = await request(app).post('/login').send({ email: 'ada@example.com', password: PASSWORD });

    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.user).toEqual({ id: expect.any(String), email: 'ada@example.com', displayName: 'Ada', role: 'user' });

    // The token is genuine: it verifies with the secret and names this user.
    const payload = jwt.verify(res.body.token, process.env.JWT_SECRET);
    expect(payload.sub).toBe(res.body.user.id);
    expect(payload.email).toBe('ada@example.com');
    expect(payload.role).toBe('user');
  });

  it('returns 401 and no token for a wrong password', async () => {
    await request(app).post('/signup').send({ email: 'ada@example.com', password: PASSWORD, displayName: 'Ada' });

    const res = await request(app).post('/login').send({ email: 'ada@example.com', password: 'wrong-password' });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Invalid email or password.' });
    expect(res.body.token).toBeUndefined();
  });
});

describe('protected routes', () => {
  it('GET /tasks with no Authorization header returns 401', async () => {
    const res = await request(app).get('/tasks');

    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/log in/i);
  });

  it("returns 403 when user B deletes user A's task, and the task survives", async () => {
    const userA = await signUpAndLogIn('a@example.com', 'User A');
    const userB = await signUpAndLogIn('b@example.com', 'User B');

    const created = await request(app)
      .post('/tasks')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ title: "A's task" });
    expect(created.status).toBe(201);
    expect(created.body.userId).toBe(userA.id);

    const res = await request(app)
      .delete(`/tasks/${created.body._id}`)
      .set('Authorization', `Bearer ${userB.token}`);

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'You do not have permission to delete this task.' });

    // The 403 must mean nothing was written: the task is still there, unchanged.
    const stillThere = await Task.findById(created.body._id);
    expect(stillThere).not.toBeNull();
    expect(stillThere.title).toBe("A's task");
    expect(stillThere.userId.toString()).toBe(userA.id);
  });
});
