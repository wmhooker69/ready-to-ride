import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../../app.js';
import Bike from '../../models/Bike.js';
import Document from '../../models/Document.js';
import MaintenanceTask from '../../models/MaintenanceTask.js';
import Notification from '../../models/Notification.js';
import User from '../../models/User.js';
import { buildSummary, dedupeKeyFor, describe as describeItem, runMonthlySummaries } from '../../services/monthlySummary.js';

// Throwaway MongoDB: never touches real data.
let mongo;
process.env.JWT_SECRET = 'test-only-secret-not-used-anywhere-else';
const SECRET = 'test-job-secret';

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: 'jobs-test' });
  await Notification.init(); // build the unique index before the tests rely on it
}, 120_000);
afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

const DAY = 24 * 60 * 60 * 1000;
const fromNow = (days, now = Date.now()) => new Date(now + days * DAY);

const PASSWORD = 'correct-horse-battery';
async function rider(email) {
  const res = await request(app).post('/api/auth/signup').send({ email, password: PASSWORD, displayName: 'Rider' }).expect(201);
  const user = await User.findOne({ email });
  return { id: user._id, auth: { Authorization: `Bearer ${res.body.token}` } };
}
const addBike = (owner, extra = {}) =>
  Bike.create({ owner, type: 'trike', make: 'Harley-Davidson', model: 'Tri Glide Ultra', year: 2023, nickname: 'Big Red', odometer: 10000, ...extra });
const addDoc = (owner, bike, days, title = 'Insurance', now) =>
  Document.create({ owner, bike: bike?._id ?? null, kind: 'insurance', title, expiresOn: fromNow(days, now) });
// Due by mileage in `miles` miles; the date is a year away.
const addMilesTask = (owner, bike, miles, title = 'Oil change') =>
  MaintenanceTask.create({ owner, bike: bike._id, title, intervalMonths: 12, lastDoneDate: new Date(), intervalMiles: 5000, lastDoneOdometer: bike.odometer + miles - 5000 });

const NO_HEADER = Symbol('no header');
const runJob = (secret = SECRET) => {
  const req = request(app).post('/api/jobs/monthly');
  return secret === NO_HEADER ? req : req.set('x-job-secret', secret);
};

let ann;
let bob;
beforeEach(async () => {
  process.env.JOB_SECRET = SECRET;
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
  ann = await rider('ann@example.com');
  bob = await rider('bob@example.com');
});

describe('who can run it', () => {
  test.each([
    ['no x-job-secret header', NO_HEADER],
    ['the wrong secret', 'guess'],
    ['an empty secret', ''],
    ['the secret with extra text', `${SECRET}x`],
  ])('%s: 401 and nothing is created', async (_label, secret) => {
    const bike = await addBike(ann.id);
    await addDoc(ann.id, bike, -1);
    const res = await runJob(secret);
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ message: 'Not allowed.' });
    expect(await Notification.countDocuments()).toBe(0);
  });

  test('JOB_SECRET not set on the server: 503, and it does not run', async () => {
    delete process.env.JOB_SECRET;
    const bike = await addBike(ann.id);
    await addDoc(ann.id, bike, -1);
    const res = await runJob('anything');
    expect(res.status).toBe(503);
    expect(res.body.message).toBe('Scheduled jobs are turned off on this server.');
    expect(await Notification.countDocuments()).toBe(0);
  });

  test('a rider\'s login token is not enough', async () => {
    const res = await request(app).post('/api/jobs/monthly').set(ann.auth);
    expect(res.status).toBe(401);
  });

  test('only POST', async () => {
    expect((await request(app).get('/api/jobs/monthly').set('x-job-secret', SECRET)).status).toBe(404);
  });
});

describe('running it', () => {
  test('one summary per rider with something due; replies with only a count', async () => {
    const annBike = await addBike(ann.id);
    await addDoc(ann.id, annBike, -3, 'Registration');
    await addMilesTask(ann.id, annBike, 200);
    const bobBike = await addBike(bob.id, { nickname: 'Blue' });
    await addDoc(bob.id, bobBike, 40); // inside the 45-day window
    const carl = await rider('carl@example.com');
    const carlBike = await addBike(carl.id);
    await addDoc(carl.id, carlBike, 90); // nothing due: no summary

    const res = await runJob();
    expect(res.status).toBe(200);
    expect(res.body.created).toBe(2);
    expect(Object.keys(res.body).sort()).toEqual(['created', 'seasonal']); // counts only
    expect(JSON.stringify(res.body)).not.toMatch(/@|Rider|Big Red/);

    const annNote = await Notification.findOne({ user: ann.id }).lean();
    expect(annNote).toMatchObject({ type: 'monthly', level: 'danger', readAt: null, link: '/maintenance' });
    expect(annNote.dedupeKey).toBe(dedupeKeyFor(ann.id, new Date()));
    expect(annNote.dedupeKey).toMatch(new RegExp(`^monthly-${ann.id}-\\d{4}-\\d{2}$`));
    expect(annNote.body).toMatch(/^Expired or overdue\n- Registration \(Big Red\): expired /);
    expect(annNote.body).toMatch(/\n\nDue before next month\n- Oil change \(Big Red\): due .* or in 200 mi, whichever comes first$/);
    expect(annNote.createdAt).toBeInstanceOf(Date);

    const bobNote = await Notification.findOne({ user: bob.id }).lean();
    expect(bobNote.level).toBe('warning');
    expect(bobNote.body).not.toMatch(/Expired or overdue/);
    expect(bobNote.body).toMatch(/^Due before next month\n- Insurance \(Blue\): expires .*, in (39|40) days$/);
    expect(await Notification.countDocuments({ user: carl.id })).toBe(0);
  });

  test('running it twice in a month creates nothing the second time', async () => {
    const bike = await addBike(ann.id);
    await addDoc(ann.id, bike, -1);
    expect((await runJob()).body.created).toBe(1);
    expect((await runJob()).body.created).toBe(0);
    expect(await Notification.countDocuments()).toBe(1);
  });

  test('a new month gets a new summary; the old one is kept', async () => {
    const bike = await addBike(ann.id);
    const dec = new Date('2026-12-02T08:00:00Z');
    const jan = new Date('2027-01-02T08:00:00Z');
    await Document.create({ owner: ann.id, bike: bike._id, kind: 'insurance', title: 'Insurance', expiresOn: new Date('2026-12-01T00:00:00Z') });
    expect(await runMonthlySummaries({ now: dec })).toEqual({ created: 1, failed: 0 });
    expect(await runMonthlySummaries({ now: dec })).toEqual({ created: 0, failed: 0 });
    expect(await runMonthlySummaries({ now: jan })).toEqual({ created: 1, failed: 0 });
    const keys = (await Notification.find().sort({ createdAt: 1 }).lean()).map((n) => n.dedupeKey);
    expect(keys).toEqual([`monthly-${ann.id}-2026-12`, `monthly-${ann.id}-2027-01`]);
    const titles = (await Notification.find().sort({ createdAt: 1 }).lean()).map((n) => n.title);
    expect(titles).toEqual(['Your December 2026 summary', 'Your January 2027 summary']);
  });

  test('the same key for another user is fine: unique per user, not overall', async () => {
    await Notification.create({ user: ann.id, title: 't', body: 'b', type: 'monthly', level: 'info', dedupeKey: 'k' });
    await Notification.create({ user: bob.id, title: 't', body: 'b', type: 'monthly', level: 'info', dedupeKey: 'k' });
    await expect(Notification.create({ user: ann.id, title: 't', body: 'b', type: 'monthly', level: 'info', dedupeKey: 'k' }))
      .rejects.toThrow(/duplicate key/);
  });

  test('nothing to report for anyone: created 0', async () => {
    expect((await runJob()).body.created).toBe(0);
  });
});

describe('summary text', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  const item = (fields) => ({ kind: 'task', title: 'Oil change', bike: { name: 'Big Red' }, dueDate: '2026-12-20', daysLeft: 10, milesLeft: 300, status: 'soon', ...fields });

  test('each kind of line', () => {
    expect(describeItem(item({ milesLeft: -120, status: 'expired' }))).toBe('Oil change (Big Red): overdue by 120 mi');
    expect(describeItem(item({ dueDate: '2026-12-01', daysLeft: -9, status: 'expired' }))).toBe('Oil change (Big Red): overdue since Dec 1, 2026');
    expect(describeItem(item({ daysLeft: 0 }))).toBe('Oil change (Big Red): due today');
    expect(describeItem(item({}))).toBe('Oil change (Big Red): due Dec 20, 2026 or in 300 mi, whichever comes first');
    const doc = { kind: 'document', title: 'Riding license', bike: null };
    expect(describeItem({ ...doc, dueDate: '2026-12-11', daysLeft: 1 })).toBe('Riding license: expires Dec 11, 2026, in 1 day');
    expect(describeItem({ ...doc, dueDate: '2026-12-10', daysLeft: 0 })).toBe('Riding license: expires today');
    expect(describeItem({ ...doc, dueDate: '2026-11-30', daysLeft: -10 })).toBe('Riding license: expired Nov 30, 2026');
  });

  test('no items: no summary', () => {
    expect(buildSummary([], now)).toBeNull();
  });

  test('only upcoming items: warning, one section', () => {
    const s = buildSummary([item({ status: 'urgent' })], now);
    expect(s.level).toBe('warning');
    expect(s.body.startsWith('Due before next month\n')).toBe(true);
  });
});

describe('clean-up', () => {
  test("deleting a bike deletes its tasks and documents, not the rider's others", async () => {
    const res = await request(app).post('/api/bikes').set(ann.auth)
      .send({ type: 'motorcycle', make: 'Honda', model: 'Rebel 500', year: 2022, odometer: 6000 }).expect(201);
    const gone = await Bike.findById(res.body._id);
    const kept = await addBike(ann.id);
    await addMilesTask(ann.id, gone, 100);
    await addDoc(ann.id, gone, 5);
    await addMilesTask(ann.id, kept, 100);
    await addDoc(ann.id, null, 5, 'Riding license');
    await request(app).delete(`/api/bikes/${gone._id}`).set(ann.auth).expect(200);
    expect(await MaintenanceTask.countDocuments({ bike: gone._id })).toBe(0);
    expect(await Document.countDocuments({ bike: gone._id })).toBe(0);
    expect(await MaintenanceTask.countDocuments({ bike: kept._id })).toBe(1);
    expect(await Document.countDocuments({ title: 'Riding license' })).toBe(1);
  });

  test('deleting an account deletes its tasks, documents and notifications', async () => {
    const bike = await addBike(ann.id);
    await addMilesTask(ann.id, bike, -1);
    await addDoc(ann.id, null, -1, 'Riding license');
    await runJob();
    await request(app).delete('/users/me').set(ann.auth).send({ password: PASSWORD }).expect(200);
    for (const Model of [MaintenanceTask, Document]) expect(await Model.countDocuments({ owner: ann.id })).toBe(0);
    expect(await Notification.countDocuments({ user: ann.id })).toBe(0);
  });
});
