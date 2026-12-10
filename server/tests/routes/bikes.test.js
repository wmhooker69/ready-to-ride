import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../../app.js';
import Bike from '../../models/Bike.js';
import User from '../../models/User.js';

// Throwaway MongoDB: real data is never touched.
let mongo;
process.env.JWT_SECRET = 'test-only-secret-not-used-anywhere-else';

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: 'first-server-bikes-test' });
}, 120_000);

afterEach(async () => {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

const PASSWORD = 'correct-horse-battery';

async function signUpAndLogIn(email) {
  await request(app).post('/signup').send({ email, password: PASSWORD, name: 'Rider' }).expect(201);
  const res = await request(app).post('/login').send({ email, password: PASSWORD }).expect(200);
  return { id: res.body.user.id, token: res.body.token };
}

const auth = (user) => ({ Authorization: `Bearer ${user.token}` });

const SPYDER = { type: 'spyder', make: 'Can-Am', model: 'Spyder RT', year: 2021 };
const MISSING_ID = new mongoose.Types.ObjectId().toString();

let rider;

beforeEach(async () => {
  rider = await signUpAndLogIn('rider@example.com');
});

describe('login is required', () => {
  test.each([
    ['get', '/api/bikes'],
    ['post', '/api/bikes'],
    ['get', `/api/bikes/${MISSING_ID}`],
    ['put', `/api/bikes/${MISSING_ID}`],
    ['delete', `/api/bikes/${MISSING_ID}`],
  ])('%s %s without a token is 401', async (method, url) => {
    const res = await request(app)[method](url).send(SPYDER);
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/log in/i);
  });

  test('a bad token is 401', async () => {
    const res = await request(app).get('/api/bikes').set('Authorization', 'Bearer not-a-real-token');
    expect(res.status).toBe(401);
  });
});

describe('POST /api/bikes', () => {
  test('creates a bike owned by the logged-in user', async () => {
    const res = await request(app)
      .post('/api/bikes')
      .set(auth(rider))
      .send({ ...SPYDER, nickname: ' Red Rocket ', vin: '57xaauff8j8131234', mileage: 12500 });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      ...SPYDER,
      nickname: 'Red Rocket',
      vin: '57XAAUFF8J8131234',
      mileage: 12500,
      userId: rider.id,
    });
    expect(await Bike.countDocuments({ userId: rider.id })).toBe(1);
  });

  test('fills in defaults for the optional fields', async () => {
    const res = await request(app).post('/api/bikes').set(auth(rider)).send(SPYDER).expect(201);
    expect(res.body).toMatchObject({ nickname: '', vin: '', mileage: 0 });
  });

  test.each([
    [{ ...SPYDER, type: undefined }, 'Type is required'],
    [{ ...SPYDER, type: 'scooter' }, 'Type must be one of motorcycle, spyder, slingshot, trike (lowercase)'],
    [{ ...SPYDER, make: undefined }, 'Make is required'],
    [{ ...SPYDER, make: '   ' }, 'Make cannot be blank'],
    [{ ...SPYDER, model: 42 }, 'Model must be text'],
    [{ ...SPYDER, nickname: 'x'.repeat(51) }, 'Nickname must be 50 characters or fewer'],
    [{ ...SPYDER, year: undefined }, 'Year is required'],
    [{ ...SPYDER, year: '2021' }, 'Year must be a whole number, not in quotes, for example 2021'],
    [{ ...SPYDER, year: 1850 }, /^Year must be between 1900 and \d{4}$/],
    [{ ...SPYDER, vin: 'SHORTVIN' }, /^VIN must be 17 letters/],
    [{ ...SPYDER, mileage: -5 }, 'Mileage must be a whole number of miles, 0 or more, not in quotes'],
    [{ ...SPYDER, mileage: '100' }, 'Mileage must be a whole number of miles, 0 or more, not in quotes'],
    [{ ...SPYDER, color: 'red' }, /^Unknown field: color\./],
  ])('rejects %j', async (body, message) => {
    const res = await request(app).post('/api/bikes').set(auth(rider)).send(body);
    expect(res.status).toBe(400);
    expect(res.body.error).toEqual(typeof message === 'string' ? message : expect.stringMatching(message));
    expect(await Bike.countDocuments()).toBe(0);
  });

  test('refuses a userId, so nobody can create a bike for someone else', async () => {
    const other = await signUpAndLogIn('other@example.com');
    const res = await request(app).post('/api/bikes').set(auth(rider)).send({ ...SPYDER, userId: other.id });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Do not send userId/);
    expect(await Bike.countDocuments()).toBe(0);
  });

  test('rejects a body that is not a JSON object', async () => {
    const res = await request(app).post('/api/bikes').set(auth(rider)).send([SPYDER]);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/must be a JSON object/);
  });

  test('is 401 when the account was deleted after logging in', async () => {
    await User.deleteOne({ _id: rider.id });
    const res = await request(app).post('/api/bikes').set(auth(rider)).send(SPYDER);
    expect(res.status).toBe(401);
    expect(await Bike.countDocuments()).toBe(0);
  });
});

describe('reading bikes', () => {
  let mine;
  let theirs;

  beforeEach(async () => {
    const other = await signUpAndLogIn('other@example.com');
    mine = await Bike.create({ ...SPYDER, userId: rider.id });
    theirs = await Bike.create({ type: 'slingshot', make: 'Polaris', model: 'Slingshot R', year: 2022, userId: other.id });
  });

  test('GET /api/bikes lists only my bikes, newest first', async () => {
    const newer = await Bike.create({ type: 'trike', make: 'Harley-Davidson', model: 'Tri Glide', year: 2023, userId: rider.id });

    const res = await request(app).get('/api/bikes').set(auth(rider)).expect(200);

    expect(res.body.map((b) => b._id)).toEqual([newer.id, mine.id]);
  });

  test('GET /api/bikes/:id returns my bike', async () => {
    const res = await request(app).get(`/api/bikes/${mine.id}`).set(auth(rider)).expect(200);
    expect(res.body).toMatchObject({ ...SPYDER, _id: mine.id });
  });

  test("GET /api/bikes/:id gives 404 for someone else's bike", async () => {
    const res = await request(app).get(`/api/bikes/${theirs.id}`).set(auth(rider));
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Bike not found');
  });

  test('GET /api/bikes/:id gives 404 for an id that does not exist', async () => {
    await request(app).get(`/api/bikes/${MISSING_ID}`).set(auth(rider)).expect(404);
  });

  test('GET /api/bikes/:id gives 400 for an id that cannot be valid', async () => {
    const res = await request(app).get('/api/bikes/abc').set(auth(rider));
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Bike id is not valid');
  });
});

describe('PUT /api/bikes/:id', () => {
  let bike;

  beforeEach(async () => {
    bike = await Bike.create({ ...SPYDER, mileage: 1000, userId: rider.id });
  });

  test('changes only the fields sent', async () => {
    const res = await request(app).put(`/api/bikes/${bike.id}`).set(auth(rider)).send({ mileage: 15000, nickname: 'Big Red' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ...SPYDER, mileage: 15000, nickname: 'Big Red' });
    expect((await Bike.findById(bike.id)).mileage).toBe(15000);
  });

  test('a blank VIN clears it', async () => {
    await Bike.updateOne({ _id: bike.id }, { vin: '57XAAUFF8J8131234' });
    const res = await request(app).put(`/api/bikes/${bike.id}`).set(auth(rider)).send({ vin: '' }).expect(200);
    expect(res.body.vin).toBe('');
  });

  test.each([
    [{}, /^Nothing to update/],
    [{ make: '' }, 'Make cannot be blank'],
    [{ year: 2020.5 }, 'Year must be a whole number, not in quotes, for example 2021'],
    [{ type: null }, 'Type is required'],
    [{ userId: MISSING_ID }, /Do not send userId/],
    [{ _id: MISSING_ID }, /^Unknown field: _id\./],
  ])('rejects %j and leaves the bike unchanged', async (body, message) => {
    const res = await request(app).put(`/api/bikes/${bike.id}`).set(auth(rider)).send(body);

    expect(res.status).toBe(400);
    expect(res.body.error).toEqual(typeof message === 'string' ? message : expect.stringMatching(message));
    expect(await Bike.findById(bike.id).lean()).toMatchObject({ ...SPYDER, mileage: 1000 });
  });

  test("gives 404 for someone else's bike and does not change it", async () => {
    const other = await signUpAndLogIn('other@example.com');
    const res = await request(app).put(`/api/bikes/${bike.id}`).set(auth(other)).send({ mileage: 1 });

    expect(res.status).toBe(404);
    expect((await Bike.findById(bike.id)).mileage).toBe(1000);
  });
});

describe('DELETE /api/bikes/:id', () => {
  let bike;

  beforeEach(async () => {
    bike = await Bike.create({ ...SPYDER, userId: rider.id });
  });

  test('deletes my bike', async () => {
    const res = await request(app).delete(`/api/bikes/${bike.id}`).set(auth(rider));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ message: 'Bike deleted', id: bike.id });
    expect(await Bike.exists({ _id: bike.id })).toBeNull();
  });

  test("gives 404 for someone else's bike and does not delete it", async () => {
    const other = await signUpAndLogIn('other@example.com');
    const res = await request(app).delete(`/api/bikes/${bike.id}`).set(auth(other));

    expect(res.status).toBe(404);
    expect(await Bike.exists({ _id: bike.id })).not.toBeNull();
  });

  test('a second delete of the same bike is 404', async () => {
    await request(app).delete(`/api/bikes/${bike.id}`).set(auth(rider)).expect(200);
    await request(app).delete(`/api/bikes/${bike.id}`).set(auth(rider)).expect(404);
  });
});
