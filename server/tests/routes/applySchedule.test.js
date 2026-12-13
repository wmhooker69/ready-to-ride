import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../../app.js';
import { recommendedSchedule } from '../../data/schedules.js';

// Throwaway MongoDB: never touches real data.
let mongo;
process.env.JWT_SECRET = 'test-only-secret-not-used-anywhere-else';
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: 'apply-schedule-test' });
}, 120_000);
afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

async function rider(email) {
  const res = await request(app).post('/api/auth/signup').send({ email, password: 'correct-horse-battery', displayName: 'Rider' }).expect(201);
  return { Authorization: `Bearer ${res.body.token}` };
}
async function addBike(auth, bike) {
  const res = await request(app).post('/api/bikes').set(auth).send({ year: 2021, odometer: 12000, ...bike }).expect(201);
  return res.body._id;
}
const apply = (id) => `/api/bikes/${id}/tasks/apply-schedule`;
const today = () => new Date().toISOString().slice(0, 10);

let ann;
beforeEach(async () => {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
  ann = await rider('ann@example.com');
});

describe('recommendedSchedule (data)', () => {
  test('matches the drive and skips coolant on air-cooled engines', () => {
    const titles = (make, model) => recommendedSchedule(make, model).tasks.map((t) => t.title);
    const harleyTrike = titles('Harley-Davidson', 'Tri Glide Ultra'); // air-cooled, belt
    expect(harleyTrike).toContain('Drive belt inspected');
    expect(harleyTrike).not.toContain('Coolant replaced');
    expect(harleyTrike).toContain('Primary and transmission fluid changed');
    expect(titles('Honda', 'Gold Wing Tour')).toContain('Final drive oil changed'); // shaft
  });

  test("uses the model's own valve interval when it has one (Ducati)", () => {
    const valve = (model) => recommendedSchedule('Ducati', model).tasks.find((t) => t.title === 'Valve clearance check').intervalMiles;
    expect(valve('Panigale V4')).toBe(26000);
    expect(valve('Streetfighter V4')).toBe(26000);
    expect(valve('Multistrada V4')).toBe(36000);
    expect(valve('Monster')).toBe(18000);
    expect(valve('Scrambler Icon')).toBe(18000);
  });

  test('is null for a vehicle we do not know', () => {
    expect(recommendedSchedule('Indian', 'Chieftain')).toBeNull();
  });
});

describe('GET /api/vehicles/schedule', () => {
  test('returns the schedule without logging in', async () => {
    const res = await request(app).get('/api/vehicles/schedule').query({ make: 'honda', model: 'gold wing tour' }).expect(200);
    expect(res.body.vehicle).toEqual({ make: 'Honda', model: 'Gold Wing Tour', type: 'motorcycle' });
    expect(res.body.tasks.length).toBeGreaterThan(3);
    expect(res.body.note).toMatch(/owner's manual/);
  });

  test('404 for an unknown vehicle, 400 without a model', async () => {
    await request(app).get('/api/vehicles/schedule').query({ make: 'Indian', model: 'Chieftain' }).expect(404);
    await request(app).get('/api/vehicles/schedule').query({ make: 'Honda' }).expect(400);
  });
});

describe('POST /api/bikes/:bikeId/tasks/apply-schedule', () => {
  test('adds every recommended job, counted from today and the current odometer', async () => {
    const bike = await addBike(ann, { type: 'spyder', make: 'Can-Am', model: 'Spyder RT' });
    const res = await request(app).post(apply(bike)).set(ann).expect(201);
    const expected = recommendedSchedule('Can-Am', 'Spyder RT').tasks;
    expect(res.body.added).toHaveLength(expected.length);
    expect(res.body.skipped).toEqual([]);
    expect(res.body.added[0]).toMatchObject({ lastDoneOdometer: 12000, lastDoneDate: today(), bike });
    expect(res.body.added[0].due.status).toBe('ok');

    const list = await request(app).get(`/api/bikes/${bike}/tasks`).set(ann).expect(200);
    expect(list.body).toHaveLength(expected.length);
  });

  test('pressing it twice adds nothing new', async () => {
    const bike = await addBike(ann, { type: 'spyder', make: 'Can-Am', model: 'Spyder RT' });
    await request(app).post(apply(bike)).set(ann).expect(201);
    const again = await request(app).post(apply(bike)).set(ann).expect(200);
    expect(again.body.added).toEqual([]);
    expect(again.body.skipped.length).toBeGreaterThan(0);
  });

  test('skips a job the rider already added, whatever the capitals', async () => {
    const bike = await addBike(ann, { type: 'motorcycle', make: 'Honda', model: 'Gold Wing Tour' });
    await request(app).post(`/api/bikes/${bike}/tasks`).set(ann)
      .send({ title: 'oil AND filter change', intervalMiles: 6000, intervalMonths: 12, lastDoneOdometer: 11000, lastDoneDate: today() })
      .expect(201);
    const res = await request(app).post(apply(bike)).set(ann).expect(201);
    expect(res.body.skipped).toEqual(['Oil and filter change']);
    expect(res.body.added.map((t) => t.title)).not.toContain('Oil and filter change');
  });

  test("404 for someone else's bike, a bike we have no schedule for, or no login", async () => {
    const bike = await addBike(ann, { type: 'spyder', make: 'Can-Am', model: 'Spyder RT' });
    const bob = await rider('bob@example.com');
    await request(app).post(apply(bike)).set(bob).expect(404);
    await request(app).post(apply(bike)).expect(401);

    const unknown = await addBike(ann, { type: 'motorcycle', make: 'Indian', model: 'Chieftain' });
    const res = await request(app).post(apply(unknown)).set(ann).expect(404);
    expect(res.body.message).toMatch(/owner's manual/);
  });
});
