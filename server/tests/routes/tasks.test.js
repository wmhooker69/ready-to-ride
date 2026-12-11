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

// Same rules as /api/bikes: another user's task is invisible (404, exactly
// like a missing one), the owner always comes from the token, and nothing
// another user sends can change or delete it.
describe("another user's tasks", () => {
  let mine;
  let other;
  const otherAuth = () => ({ Authorization: `Bearer ${other.token}` });
  const MISSING_ID = new mongoose.Types.ObjectId().toString();

  beforeEach(async () => {
    mine = await Task.create({ title: 'Mine', description: 'Private', userId: user.id });
    other = await signUpAndLogIn('other@example.com', 'Other');
  });

  it("doesn't show up in their list", async () => {
    const res = await request(app).get('/tasks').set(otherAuth());
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('refuses a ?userId= filter for reading someone else\'s list', async () => {
    const res = await request(app).get(`/tasks?userId=${user.id}`).set(otherAuth());
    expect(res.status).toBe(400);
  });

  it.each([
    ['get', undefined],
    ['put', { title: 'Hijacked' }],
    ['delete', undefined],
  ])('%s gets the same 404 as a task that does not exist', async (method, body) => {
    const theirs = await request(app)[method](`/tasks/${mine._id}`).set(otherAuth()).send(body);
    const missing = await request(app)[method](`/tasks/${MISSING_ID}`).set(otherAuth()).send(body);

    expect(theirs.status).toBe(404);
    expect(theirs.body).toEqual({ message: 'Task not found' });
    expect(theirs.body).toEqual(missing.body);
    expect(JSON.stringify(theirs.body)).not.toMatch(/Private|owner@example/);

    const unchanged = await Task.findById(mine._id);
    expect(unchanged).not.toBeNull();
    expect(unchanged.title).toBe('Mine');
  });

  it('cannot create a task in my name', async () => {
    const res = await request(app).post('/tasks').set(otherAuth()).send({ title: 'Planted', userId: user.id });
    expect(res.status).toBe(400);
    expect(await Task.countDocuments({ userId: user.id })).toBe(1);
  });

  it('cannot move my task onto their list, even as its owner', async () => {
    const res = await request(app).put(`/tasks/${mine._id}`).set(auth()).send({ userId: other.id });
    expect(res.status).toBe(400);
    expect((await Task.findById(mine._id)).userId.toString()).toBe(user.id);
  });

  it('the validator no longer offers userId', async () => {
    const res = await request(app).put(`/tasks/${mine._id}`).set(auth()).send({});
    expect(res.body.message).toBe('Nothing to update. Send at least one of: title, description, done or priority.');
  });
});
