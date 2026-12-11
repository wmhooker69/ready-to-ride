import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../../app.js';
import MaintenanceTask from '../../models/MaintenanceTask.js';

// Throwaway MongoDB: never touches real data.
let mongo;
process.env.JWT_SECRET = 'test-only-secret-not-used-anywhere-else';
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: 'tasks-routes-test' });
}, 120_000);
afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

async function rider(email) {
  const res = await request(app).post('/api/auth/signup').send({ email, password: 'correct-horse-battery', displayName: 'Rider' }).expect(201);
  return { Authorization: `Bearer ${res.body.token}` };
}
async function addBike(auth, odometer = 12000) {
  const res = await request(app).post('/api/bikes').set(auth).send({ type: 'spyder', make: 'Can-Am', model: 'Spyder RT', year: 2021, odometer }).expect(201);
  return res.body._id;
}
const daysAgo = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const valid = (extra = {}) => ({ title: 'Oil change', intervalMiles: 9300, intervalMonths: 12, lastDoneOdometer: 8000, lastDoneDate: daysAgo(30), ...extra });

let ann;
let bike;
const url = (id = bike) => `/api/bikes/${id}/tasks`;
beforeEach(async () => {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
  ann = await rider('ann@example.com');
  bike = await addBike(ann);
});

describe('adding a task', () => {
  test('saves it and says when it falls due', async () => {
    const res = await request(app).post(url()).set(ann).send(valid()).expect(201);
    expect(res.body).toMatchObject({ title: 'Oil change', intervalMiles: 9300, intervalMonths: 12, lastDoneOdometer: 8000, lastDoneDate: daysAgo(30), bike });
    // 8,000 + 9,300 = 17,300; bike is at 12,000 -> 5,300 miles left; about 11 months left.
    expect(res.body.due).toMatchObject({ dueOdometer: 17300, milesLeft: 5300, status: 'ok' });
    expect(res.body.due.daysLeft).toBeGreaterThan(300);
  });

  test('status shows soon, urgent and overdue', async () => {
    const status = async (extra) => (await request(app).post(url()).set(ann).send(valid(extra)).expect(201)).body.due.status;
    expect(await status({ lastDoneOdometer: 2800 })).toBe('soon'); // 100 miles left
    expect(await status({ intervalMonths: 1, lastDoneDate: daysAgo(27) })).toBe('urgent');
    expect(await status({ lastDoneOdometer: 2000 })).toBe('expired'); // 700 miles over
  });

  test.each([
    [{ title: '' }, 'Title cannot be blank'],
    [{ title: undefined }, 'Title is required'],
    [{ intervalMiles: 0 }, 'Every how many miles must be a whole number from 1 to 100,000, not in quotes'],
    [{ intervalMiles: '5000' }, 'Every how many miles must be a whole number from 1 to 100,000, not in quotes'],
    [{ intervalMonths: 121 }, 'Every how many months must be a whole number from 1 to 120, not in quotes'],
    [{ lastDoneOdometer: -1 }, 'Odometer when last done must be a whole number of miles from 0 to 1,000,000, not in quotes'],
    [{ lastDoneDate: '2026-13-01' }, 'Date last done must be a real day written as YYYY-MM-DD, for example 2026-12-11'],
    [{ lastDoneDate: '2099-01-01' }, 'Date last done cannot be in the future'],
    [{ owner: 'me' }, 'Unknown field: owner. Allowed fields are title, intervalMiles, intervalMonths, lastDoneOdometer, lastDoneDate.'],
  ])('400 for %j', async (change, message) => {
    const res = await request(app).post(url()).set(ann).send(valid(change));
    expect(res.status).toBe(400);
    expect(res.body.message).toBe(message);
    expect(await MaintenanceTask.countDocuments()).toBe(0);
  });
});

describe('listing, changing and deleting', () => {
  test('most pressing first', async () => {
    await request(app).post(url()).set(ann).send(valid({ title: 'Fine' }));
    await request(app).post(url()).set(ann).send(valid({ title: 'Overdue', lastDoneOdometer: 1000 }));
    await request(app).post(url()).set(ann).send(valid({ title: 'Soon', lastDoneOdometer: 2900 }));
    const res = await request(app).get(url()).set(ann).expect(200);
    expect(res.body.map((t) => [t.title, t.due.status])).toEqual([['Overdue', 'expired'], ['Soon', 'soon'], ['Fine', 'ok']]);
  });

  test('"done today": PUT the new date and odometer', async () => {
    const { body } = await request(app).post(url()).set(ann).send(valid({ lastDoneOdometer: 1000 })).expect(201);
    const today = new Date().toISOString().slice(0, 10);
    const res = await request(app).put(`${url()}/${body._id}`).set(ann).send({ lastDoneDate: today, lastDoneOdometer: 12000 }).expect(200);
    expect(res.body).toMatchObject({ lastDoneDate: today, lastDoneOdometer: 12000, title: 'Oil change' });
    expect(res.body.due.status).toBe('ok');
  });

  test('PUT with nothing to change: 400', async () => {
    const { body } = await request(app).post(url()).set(ann).send(valid()).expect(201);
    const res = await request(app).put(`${url()}/${body._id}`).set(ann).send({});
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/^Nothing to update/);
  });

  test('delete', async () => {
    const { body } = await request(app).post(url()).set(ann).send(valid()).expect(201);
    await request(app).delete(`${url()}/${body._id}`).set(ann).expect(200);
    expect(await MaintenanceTask.countDocuments()).toBe(0);
    await request(app).delete(`${url()}/${body._id}`).set(ann).expect(404);
  });
});

describe('only your own', () => {
  test("someone else's bike or task: 404, nothing changes", async () => {
    const { body } = await request(app).post(url()).set(ann).send(valid()).expect(201);
    const bob = await rider('bob@example.com');
    expect((await request(app).get(url()).set(bob)).status).toBe(404);
    expect((await request(app).post(url()).set(bob).send(valid())).status).toBe(404);
    expect((await request(app).put(`${url()}/${body._id}`).set(bob).send({ title: 'Mine now' })).status).toBe(404);
    expect((await request(app).delete(`${url()}/${body._id}`).set(bob)).status).toBe(404);
    const bobBike = await addBike(bob);
    expect((await request(app).put(`${url(bobBike)}/${body._id}`).set(bob).send({ title: 'Mine now' })).status).toBe(404);
    expect((await MaintenanceTask.findById(body._id)).title).toBe('Oil change');
  });

  test('no login: 401; bad ids: 400', async () => {
    expect((await request(app).get(url())).status).toBe(401);
    expect((await request(app).get('/api/bikes/nope/tasks').set(ann)).body.message).toBe('Bike id is not valid');
    expect((await request(app).delete(`${url()}/nope`).set(ann)).body.message).toBe('Task id is not valid');
  });
});
