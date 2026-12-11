import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../../app.js';
import Bike from '../../models/Bike.js';
import ServiceRecord from '../../models/ServiceRecord.js';
import { serviceOptions } from '../../data/vehicles.js';

// Throwaway MongoDB: never touches real data.
let mongo;
process.env.JWT_SECRET = 'test-only-secret-not-used-anywhere-else';
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: 'service-records-test' });
}, 120_000);
afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

const PASSWORD = 'correct-horse-battery';
async function rider(email) {
  const res = await request(app).post('/api/auth/signup').send({ email, password: PASSWORD, displayName: 'Rider' }).expect(201);
  return { Authorization: `Bearer ${res.body.token}` };
}
async function addBike(auth, extra = {}) {
  const res = await request(app).post('/api/bikes').set(auth)
    .send({ type: 'spyder', make: 'Can-Am', model: 'Spyder RT', year: 2021, odometer: 12000, ...extra }).expect(201);
  return res.body._id;
}
const today = () => new Date().toISOString().slice(0, 10);
const valid = (extra = {}) => ({ services: ['Oil and filter change'], date: '2026-11-02', odometer: 11800, ...extra });

let ann;
let bike;
const url = (id = bike) => `/api/bikes/${id}/services`;
beforeEach(async () => {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
  ann = await rider('ann@example.com');
  bike = await addBike(ann);
});

describe('logging a service', () => {
  test('saves it with everything entered and returns it', async () => {
    const res = await request(app).post(url()).set(ann)
      .send({ services: ['Oil and filter change', 'Brake fluid flush'], date: '2026-11-02', odometer: 11800, cost: 429.999, shop: ' Can-Am dealer ', notes: 'Used XPS oil' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      services: ['Oil and filter change', 'Brake fluid flush'],
      date: '2026-11-02', odometer: 11800, cost: 430, shop: 'Can-Am dealer', notes: 'Used XPS oil',
      bike, odometerUpdated: false,
    });
    expect(await ServiceRecord.countDocuments({ bike })).toBe(1);
  });

  test('only the required fields: cost null, shop and notes blank', async () => {
    const res = await request(app).post(url()).set(ann).send(valid()).expect(201);
    expect(res.body).toMatchObject({ cost: null, shop: '', notes: '' });
  });

  test('custom service names are fine; duplicates and spaces are tidied', async () => {
    const res = await request(app).post(url()).set(ann)
      .send(valid({ services: ['  Fitted heated grips ', 'Fitted heated grips', 'Oil and filter change'] })).expect(201);
    expect(res.body.services).toEqual(['Fitted heated grips', 'Oil and filter change']);
  });

  test("a higher mileage than the bike shows moves the bike's odometer up", async () => {
    const res = await request(app).post(url()).set(ann).send(valid({ odometer: 12400, date: today() })).expect(201);
    expect(res.body.odometerUpdated).toBe(true);
    expect((await Bike.findById(bike)).odometer).toBe(12400);
  });

  test('a lower mileage (an older service) never moves it down', async () => {
    await request(app).post(url()).set(ann).send(valid({ odometer: 3000 })).expect(201);
    expect((await Bike.findById(bike)).odometer).toBe(12000);
  });

  test('today is allowed', async () => {
    await request(app).post(url()).set(ann).send(valid({ date: today() })).expect(201);
  });

  test.each([
    ['no services', { services: [] }, 'Choose at least one service (up to 20)'],
    ['services not a list', { services: 'Oil' }, 'Choose at least one service (up to 20)'],
    ['a blank service', { services: ['Oil', '  '] }, 'Each service must be text, and not blank'],
    ['a service that is not text', { services: [5] }, 'Each service must be text, and not blank'],
    ['a very long service', { services: ['x'.repeat(101)] }, 'Each service must be 100 characters or fewer'],
    ['no date', { date: undefined }, 'Date is required'],
    ['a date in another format', { date: '11/02/2026' }, 'Date must be a real day written as YYYY-MM-DD, for example 2026-12-11'],
    ['a day that does not exist', { date: '2026-02-30' }, 'Date must be a real day written as YYYY-MM-DD, for example 2026-12-11'],
    ['a future date', { date: '2099-01-01' }, 'Date cannot be in the future'],
    ['no odometer', { odometer: undefined }, 'Odometer is required'],
    ['odometer in quotes', { odometer: '11800' }, 'Odometer must be a whole number of miles, 0 or more, not in quotes'],
    ['odometer negative', { odometer: -1 }, 'Odometer must be a whole number of miles, 0 or more, not in quotes'],
    ['odometer too high', { odometer: 1_000_001 }, 'Odometer must be 1,000,000 miles or less'],
    ['cost in quotes', { cost: '40' }, 'Cost must be a number of dollars from 0 to 100,000, not in quotes'],
    ['negative cost', { cost: -5 }, 'Cost must be a number of dollars from 0 to 100,000, not in quotes'],
    ['shop not text', { shop: 4 }, 'Shop must be text'],
    ['unknown field', { owner: 'x' }, 'Unknown field: owner. Allowed fields are services, date, odometer, cost, shop, notes.'],
  ])('400 for %s', async (_label, change, message) => {
    const res = await request(app).post(url()).set(ann).send(valid(change));
    expect(res.status).toBe(400);
    expect(res.body.message).toBe(message);
    expect(await ServiceRecord.countDocuments()).toBe(0);
  });

  test('400 for a body that is not an object', async () => {
    const res = await request(app).post(url()).set(ann).send([valid()]);
    expect(res.status).toBe(400);
  });
});

describe('listing and deleting', () => {
  test('newest first, only for that bike', async () => {
    const other = await addBike(ann, { nickname: 'Other' });
    await request(app).post(url()).set(ann).send(valid({ date: '2025-03-01', odometer: 5000, services: ['Old'] }));
    await request(app).post(url()).set(ann).send(valid({ date: '2026-11-02', odometer: 11800, services: ['New'] }));
    await request(app).post(url(other)).set(ann).send(valid({ services: ['Other bike'] }));
    const res = await request(app).get(url()).set(ann).expect(200);
    expect(res.body.map((r) => r.services[0])).toEqual(['New', 'Old']);
    expect(res.body[0].date).toBe('2026-11-02');
  });

  test('a bike with no records: empty list', async () => {
    expect((await request(app).get(url()).set(ann).expect(200)).body).toEqual([]);
  });

  test('delete one record', async () => {
    const { body } = await request(app).post(url()).set(ann).send(valid()).expect(201);
    const res = await request(app).delete(`${url()}/${body._id}`).set(ann).expect(200);
    expect(res.body).toEqual({ message: 'Service record deleted', id: body._id });
    expect(await ServiceRecord.countDocuments()).toBe(0);
    await request(app).delete(`${url()}/${body._id}`).set(ann).expect(404);
  });

  test('deleting the bike deletes its records', async () => {
    await request(app).post(url()).set(ann).send(valid()).expect(201);
    await request(app).delete(`/api/bikes/${bike}`).set(ann).expect(200);
    expect(await ServiceRecord.countDocuments()).toBe(0);
  });
});

describe('only your own bikes', () => {
  test('no login: 401', async () => {
    expect((await request(app).get(url())).status).toBe(401);
    expect((await request(app).post(url()).send(valid())).status).toBe(401);
  });

  test("someone else's bike: 404 for reading, logging and deleting; nothing changes", async () => {
    const { body } = await request(app).post(url()).set(ann).send(valid()).expect(201);
    const bob = await rider('bob@example.com');
    expect((await request(app).get(url()).set(bob)).body).toEqual({ message: 'Bike not found' });
    expect((await request(app).post(url()).set(bob).send(valid({ odometer: 99999 }))).status).toBe(404);
    expect((await request(app).delete(`${url()}/${body._id}`).set(bob)).status).toBe(404);
    expect(await ServiceRecord.countDocuments()).toBe(1);
    expect((await Bike.findById(bike)).odometer).toBe(12000);
  });

  test("a record can't be deleted through another of your bikes", async () => {
    const other = await addBike(ann);
    const { body } = await request(app).post(url()).set(ann).send(valid()).expect(201);
    expect((await request(app).delete(`${url(other)}/${body._id}`).set(ann)).status).toBe(404);
  });

  test('bad ids: 400', async () => {
    expect((await request(app).get('/api/bikes/nope/services').set(ann)).body).toEqual({ message: 'Bike id is not valid' });
    expect((await request(app).delete(`${url()}/nope`).set(ann)).body).toEqual({ message: 'Service record id is not valid' });
  });
});

describe('GET /api/vehicles/services', () => {
  test('suited to the vehicle', async () => {
    const spyder = (await request(app).get('/api/vehicles/services').query({ make: 'Can-Am', model: 'Spyder RT' })).body.services;
    expect(spyder).toContain('Front tires replaced');
    expect(spyder).toContain('Drive belt replaced');
    expect(spyder).not.toContain('Chain and sprockets replaced');

    const trike = serviceOptions('Harley-Davidson', 'Tri Glide Ultra');
    expect(trike).toEqual(expect.arrayContaining(['Rear tires replaced', 'Primary and transmission fluid changed']));
    expect(trike).not.toContain('Coolant replaced');

    expect(serviceOptions('Honda', 'Gold Wing Tour')).toContain('Final drive oil changed');
    expect(serviceOptions('Yamaha', 'MT-07')).toEqual(expect.arrayContaining(['Chain cleaned and lubricated', 'Coolant replaced', 'Front tire replaced', 'Rear tire replaced']));
  });

  test('unknown or missing vehicle: the full list', async () => {
    const res = await request(app).get('/api/vehicles/services').query({ make: 'Triumph', model: 'Bonneville' }).expect(200);
    expect(res.body.services).toEqual(expect.arrayContaining(['Chain and sprockets replaced', 'Drive belt replaced', 'Final drive oil changed']));
    expect((await request(app).get('/api/vehicles/services').expect(200)).body.services.length).toBeGreaterThan(10);
  });
});

describe('logging a service marks the matching schedule task done', () => {
  const addTask = (extra = {}) =>
    request(app).post(`${url()}`.replace('/services', '/tasks')).set(ann)
      .send({ title: 'Oil and filter change', intervalMiles: 9300, intervalMonths: 12, lastDoneOdometer: 1000, lastDoneDate: '2025-01-15', ...extra })
      .expect(201)
      .then((res) => res.body);
  const task = async (id) => (await request(app).get(url().replace('/services', '/tasks')).set(ann)).body.find((t) => t._id === id);

  test('same name: the task restarts from the service date and odometer', async () => {
    const oil = await addTask();
    const brakes = await addTask({ title: 'Brake fluid flush' });
    const res = await request(app).post(url()).set(ann)
      .send(valid({ services: ['oil and  filter change', 'Air filter replaced'], date: '2026-11-02', odometer: 11800 })).expect(201);
    expect(res.body.tasksUpdated).toEqual([{ _id: oil._id, title: 'Oil and filter change' }]);
    expect(await task(oil._id)).toMatchObject({ lastDoneDate: '2026-11-02', lastDoneOdometer: 11800 });
    expect(await task(brakes._id)).toMatchObject({ lastDoneDate: '2025-01-15', lastDoneOdometer: 1000 });
  });

  test('an older service never winds the task back', async () => {
    const oil = await addTask({ lastDoneDate: '2026-10-01', lastDoneOdometer: 11000 });
    const res = await request(app).post(url()).set(ann).send(valid({ date: '2025-03-01', odometer: 5000 })).expect(201);
    expect(res.body.tasksUpdated).toEqual([]);
    expect(await task(oil._id)).toMatchObject({ lastDoneDate: '2026-10-01', lastDoneOdometer: 11000 });
  });

  test('same day: only if the mileage is higher', async () => {
    const oil = await addTask({ lastDoneDate: '2026-11-02', lastDoneOdometer: 11000 });
    expect((await request(app).post(url()).set(ann).send(valid({ odometer: 10900 }))).body.tasksUpdated).toEqual([]);
    expect((await request(app).post(url()).set(ann).send(valid({ odometer: 11800 }))).body.tasksUpdated).toHaveLength(1);
    expect((await task(oil._id)).lastDoneOdometer).toBe(11800);
  });

  test("another bike's task with the same name is left alone", async () => {
    const other = await addBike(ann);
    const res = await request(app).post(`/api/bikes/${other}/tasks`).set(ann)
      .send({ title: 'Oil and filter change', intervalMiles: 9300, intervalMonths: 12, lastDoneOdometer: 1000, lastDoneDate: '2025-01-15' }).expect(201);
    await request(app).post(url()).set(ann).send(valid()).expect(201);
    const after = (await request(app).get(`/api/bikes/${other}/tasks`).set(ann)).body[0];
    expect(after).toMatchObject({ _id: res.body._id, lastDoneOdometer: 1000 });
  });

  test('no matching task: tasksUpdated is empty', async () => {
    expect((await request(app).post(url()).set(ann).send(valid()).expect(201)).body.tasksUpdated).toEqual([]);
  });
});
