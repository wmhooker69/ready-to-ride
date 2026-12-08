import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../../app.js';
import Task from '../../models/Task.js';

// Tests run against a throwaway MongoDB that lives in memory for this run
// only. It never reads MONGODB_URI, so your real data can't be touched.
let mongo;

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

describe('GET /tasks', () => {
  it('returns an array', async () => {
    await Task.create({ title: 'First task' });

    const res = await request(app).get('/tasks');

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body).toHaveLength(1);
  });
});

describe('GET /tasks/:id', () => {
  it('returns one task', async () => {
    const task = await Task.create({ title: 'Find me' });

    const res = await request(app).get(`/tasks/${task._id}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(false);
    expect(res.body._id).toBe(task._id.toString());
    expect(res.body.title).toBe('Find me');
  });
});

describe('POST /tasks', () => {
  it('creates a task', async () => {
    const res = await request(app).post('/tasks').send({ title: 'Write tests' });

    expect(res.status).toBe(201);
    expect(res.body.title).toBe('Write tests');
    expect(res.body._id).toBeDefined();
  });

  it('returns 400 when the required title is missing', async () => {
    const res = await request(app).post('/tasks').send({ description: 'No title here' });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Title is required');
    expect(await Task.countDocuments()).toBe(0);
  });
});
