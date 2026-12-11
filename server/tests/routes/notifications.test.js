import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../../app.js';
import Notification from '../../models/Notification.js';
import User from '../../models/User.js';
import { ensureStarterNotes } from '../../services/starterNotes.js';

// Throwaway MongoDB: never touches real data.
let mongo;
process.env.JWT_SECRET = 'test-only-secret-not-used-anywhere-else';
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: 'notifications-test' });
}, 120_000);
afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

async function rider(email) {
  const res = await request(app).post('/api/auth/signup').send({ email, password: 'correct-horse-battery', displayName: 'Rider' }).expect(201);
  return { auth: { Authorization: `Bearer ${res.body.token}` }, id: (await User.findOne({ email }))._id };
}
const note = (user, n, extra = {}) =>
  Notification.create({ user, title: `Note ${n}`, body: 'Body', type: 'monthly', level: 'warning', dedupeKey: `k${n}`, link: '/maintenance', ...extra });

let ann;
let bob;
beforeEach(async () => {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
  ann = await rider('ann@example.com');
  bob = await rider('bob@example.com');
  // Start each rider with the starter reminders already there and read, so
  // the counts below are about the notes each test makes.
  await ensureStarterNotes(ann.id);
  await ensureStarterNotes(bob.id);
  await Notification.updateMany({}, { readAt: new Date() });
});

test('lists your own, newest first, with the unread count', async () => {
  await note(ann.id, 1);
  await note(ann.id, 2, { readAt: new Date() });
  await note(ann.id, 3);
  await note(bob.id, 4);
  const res = await request(app).get('/api/notifications').set(ann.auth).expect(200);
  expect(res.body.unread).toBe(2);
  expect(res.body.notifications.filter((n) => n.type !== 'reminder').map((n) => n.title)).toEqual(['Note 3', 'Note 2', 'Note 1']);
  expect(Object.keys(res.body.notifications[0]).sort()).toEqual(['_id', 'body', 'createdAt', 'level', 'link', 'readAt', 'title', 'type']);
});

test('at most 30', async () => {
  for (let i = 0; i < 35; i += 1) await note(ann.id, i);
  const res = await request(app).get('/api/notifications').set(ann.auth).expect(200);
  expect(res.body.notifications).toHaveLength(30);
  expect(res.body.unread).toBe(35);
});

test('mark one read; again is harmless', async () => {
  const n = await note(ann.id, 1);
  const first = await request(app).post(`/api/notifications/${n._id}/read`).set(ann.auth).expect(200);
  expect(first.body.readAt).toBeTruthy();
  const again = await request(app).post(`/api/notifications/${n._id}/read`).set(ann.auth).expect(200);
  expect(again.body.readAt).toBe(first.body.readAt);
  expect((await request(app).get('/api/notifications').set(ann.auth)).body.unread).toBe(0);
});

test('mark all read: only your own', async () => {
  await note(ann.id, 1);
  await note(ann.id, 2);
  await note(bob.id, 3);
  expect((await request(app).post('/api/notifications/read-all').set(ann.auth).expect(200)).body).toEqual({ updated: 2 });
  expect(await Notification.countDocuments({ user: bob.id, readAt: null })).toBe(1);
});

test("someone else's: 404 and unchanged; no login 401; bad id 400", async () => {
  const n = await note(bob.id, 1);
  expect((await request(app).post(`/api/notifications/${n._id}/read`).set(ann.auth)).status).toBe(404);
  expect((await Notification.findById(n._id)).readAt).toBeNull();
  expect((await request(app).get('/api/notifications')).status).toBe(401);
  expect((await request(app).post('/api/notifications/nope/read').set(ann.auth)).body.message).toBe('Notification id is not valid');
});

test('starter reminders: Check tires and Check battery, once per rider, stay read', async () => {
  await Notification.deleteMany({});
  const first = await request(app).get('/api/notifications').set(ann.auth).expect(200);
  expect(first.body.unread).toBe(2);
  expect(first.body.notifications.map((n) => n.title).sort()).toEqual(['Check battery', 'Check tires']);
  expect(first.body.notifications.every((n) => n.type === 'reminder' && n.link === '/maintenance')).toBe(true);
  await Promise.all([1, 2, 3].map(() => request(app).get('/api/notifications').set(ann.auth).expect(200)));
  expect(await Notification.countDocuments({ user: ann.id })).toBe(2);
  await request(app).post('/api/notifications/read-all').set(ann.auth).expect(200);
  expect((await request(app).get('/api/notifications').set(ann.auth)).body.unread).toBe(0);
  expect(await Notification.countDocuments({ user: bob.id })).toBe(0);
});
