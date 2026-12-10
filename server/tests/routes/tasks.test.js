import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../../app.js';
import Task from '../../models/Task.js';

// Tests run against a throwaway MongoDB that lives in memory for this run
// only. It never reads MONGODB_URI, so your real data can't be touched.
let mongo;

// A secret just for tests, so they don't depend on the one in .env.
process.env.JWT_SECRET = 'test-only-secret-not-used-anywhere-else';

// The first run downloads a MongoDB binary (about 100 MB, cached after that),
// so this setup gets 2 minutes instead of Jest's default 5 seconds.
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: 'first-server-test' });
}, 120_000);

// Every test starts with one logged-in user. Tasks now need an owner and a
// token, so this is the "someone is logged in" baseline for the CRUD tests.
let user;
beforeEach(async () => {
  user = await signUpAndLogIn('owner@example.com');
});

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
  await request(app).post('/api/auth/signup').send({ email, password: PASSWORD, displayName: name }).expect(201);
  const res = await request(app).post('/api/auth/login').send({ email, password: PASSWORD }).expect(200);
  return { id: res.body.user.id, token: res.body.token };
}

const auth = () => ({ Authorization: `Bearer ${user.token}` });

describe('GET /tasks', () => {
  it('returns an array of my tasks', async () => {
    await Task.create({ title: 'First task', userId: user.id });

    const res = await request(app).get('/tasks').set(auth());

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body).toHaveLength(1);
  });
});

describe('GET /tasks/:id', () => {
  it('returns one task', async () => {
    const task = await Task.create({ title: 'Find me', userId: user.id });

    const res = await request(app).get(`/tasks/${task._id}`).set(auth());

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(false);
    expect(res.body._id).toBe(task._id.toString());
    expect(res.body.title).toBe('Find me');
  });
});

describe('POST /tasks', () => {
  it('creates a task owned by the logged-in user', async () => {
    const res = await request(app).post('/tasks').set(auth()).send({ title: 'Write tests' });

    expect(res.status).toBe(201);
    expect(res.body.title).toBe('Write tests');
    expect(res.body._id).toBeDefined();
    expect(res.body.userId).toBe(user.id);
  });

  it('returns 400 when the required title is missing', async () => {
    const res = await request(app).post('/tasks').set(auth()).send({ description: 'No title here' });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Title is required');
    expect(await Task.countDocuments()).toBe(0);
  });
});

describe('PUT /tasks/:id', () => {
  it('updates my own task', async () => {
    const task = await Task.create({ title: 'Old title', userId: user.id });

    const res = await request(app).put(`/tasks/${task._id}`).set(auth()).send({ title: 'New title' });

    expect(res.status).toBe(200);
    expect(res.body.title).toBe('New title');
    expect((await Task.findById(task._id)).title).toBe('New title');
  });
});

describe('DELETE /tasks/:id', () => {
  it('deletes my own task', async () => {
    const task = await Task.create({ title: 'Delete me', userId: user.id });

    const res = await request(app).delete(`/tasks/${task._id}`).set(auth());

    expect(res.status).toBe(200);
    expect(await Task.findById(task._id)).toBeNull();
  });
});
