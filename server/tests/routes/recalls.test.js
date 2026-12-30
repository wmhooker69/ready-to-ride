import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../../app.js';
import { NHTSA_URL, TIMEOUT_MESSAGE, UNAVAILABLE_MESSAGE, clearRecallCache } from '../../routes/recalls.js';

// Throwaway MongoDB, and a fake fetch in place of NHTSA: these tests never
// touch real data or call the real recall service.
let mongo;
process.env.JWT_SECRET = 'test-only-secret-not-used-anywhere-else';
const realFetch = globalThis.fetch;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: 'recalls-test' });
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

// Every call to the fake NHTSA, and what it answers next.
let calls;
function fakeNhtsa(status, body) {
  globalThis.fetch = async (url) => {
    calls.push(new URL(url));
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    return new Response(text, { status, headers: { 'Content-Type': 'application/json' } });
  };
}

const NO_RECALLS = { Count: 0, Message: 'Results returned successfully', results: [] };
const TWO_RECALLS = {
  Count: 2,
  Message: 'Results returned successfully',
  results: [
    {
      Manufacturer: 'Polaris Industries, Inc.',
      NHTSACampaignNumber: '18V809000',
      ReportReceivedDate: '15/11/2018',
      Component: 'BACK OVER PREVENTION: SENSING SYSTEM: CAMERA',
      Summary: 'The back-up camera  may fail internally,\n possibly blowing the fuse.',
      Consequence: 'A taillight that does not work reduces visibility.',
      Remedy: 'Dealers will replace the camera, free of charge.',
      parkIt: false,
    },
    { NHTSACampaignNumber: '16V123000', Component: 'STEERING', Summary: 'Bolts may loosen.', Remedy: 'Dealers will tighten them.' },
  ],
};

const PASSWORD = 'correct-horse-battery';
async function rider(email) {
  const res = await request(app).post('/api/auth/signup').send({ email, password: PASSWORD, displayName: 'Rider' }).expect(201);
  return { Authorization: `Bearer ${res.body.token}` };
}
async function addBike(auth, bike) {
  const res = await request(app).post('/api/bikes').set(auth).send(bike).expect(201);
  return res.body._id ?? res.body.id;
}

let alice;
let slingshotId;

beforeEach(async () => {
  calls = [];
  clearRecallCache();
  globalThis.fetch = realFetch;
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
  alice = await rider('alice@example.com');
  slingshotId = await addBike(alice, { type: 'slingshot', make: 'Polaris', model: 'Slingshot R', year: 2016 });
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('who can check', () => {
  test('without a token: 401, and NHTSA is not asked', async () => {
    fakeNhtsa(200, NO_RECALLS);
    const res = await request(app).get(`/api/recalls/${slingshotId}`);
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ message: expect.stringMatching(/log in/i) });
    expect(calls).toHaveLength(0);
  });

  test("another rider's bike: 404 Bike not found, and NHTSA is not asked", async () => {
    fakeNhtsa(200, TWO_RECALLS);
    const bob = await rider('bob@example.com');
    const res = await request(app).get(`/api/recalls/${slingshotId}`).set(bob);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: 'Bike not found' });
    expect(calls).toHaveLength(0);
  });

  test('a bike that does not exist: 404', async () => {
    fakeNhtsa(200, NO_RECALLS);
    const res = await request(app).get(`/api/recalls/${new mongoose.Types.ObjectId()}`).set(alice);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: 'Bike not found' });
  });

  test('an id that is not an id: 400, like /api/bikes/:id, and NHTSA is not asked', async () => {
    fakeNhtsa(200, NO_RECALLS);
    const res = await request(app).get('/api/recalls/not-an-id').set(alice);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message: 'Bike id is not valid' });
    expect(calls).toHaveLength(0);
  });
});

describe('looking up recalls', () => {
  test("asks NHTSA for the bike's make, model and year", async () => {
    fakeNhtsa(200, TWO_RECALLS);
    await request(app).get(`/api/recalls/${slingshotId}`).set(alice).expect(200);
    expect(calls).toHaveLength(1);
    expect(`${calls[0].origin}${calls[0].pathname}`).toBe(NHTSA_URL);
    expect(Object.fromEntries(calls[0].searchParams)).toEqual({ make: 'Polaris', model: 'Slingshot R', modelYear: '2016' });
  });

  test("uses NHTSA's own name for catalogue models, e.g. a Harley's model code", async () => {
    fakeNhtsa(200, NO_RECALLS);
    const glide = await addBike(alice, { type: 'motorcycle', make: 'Harley-Davidson', model: 'Street Glide Special', year: 2022 });
    const res = await request(app).get(`/api/recalls/${glide}`).set(alice).expect(200);
    expect(Object.fromEntries(calls[0].searchParams)).toEqual({ make: 'HARLEY-DAVIDSON', model: 'FLHXS', modelYear: '2022' });
    // The rider still sees the name they know.
    expect(res.body.vehicle).toEqual({ make: 'Harley-Davidson', model: 'Street Glide Special', year: 2022 });
  });

  test('returns the recalls in a tidy shape', async () => {
    fakeNhtsa(200, TWO_RECALLS);
    const res = await request(app).get(`/api/recalls/${slingshotId}`).set(alice);
    expect(res.status).toBe(200);
    expect(res.body.vehicle).toEqual({ make: 'Polaris', model: 'Slingshot R', year: 2016 });
    expect(res.body.count).toBe(2);
    expect(res.body.results[0]).toEqual({
      campaignNumber: '18V809000',
      component: 'BACK OVER PREVENTION: SENSING SYSTEM: CAMERA',
      summary: 'The back-up camera may fail internally, possibly blowing the fuse.',
      consequence: 'A taillight that does not work reduces visibility.',
      remedy: 'Dealers will replace the camera, free of charge.',
      reportDate: '2018-11-15',
      doNotRide: false,
    });
    // Missing fields are empty strings / null, never undefined or NHTSA extras.
    expect(res.body.results[1]).toEqual({
      campaignNumber: '16V123000', component: 'STEERING', summary: 'Bolts may loosen.',
      consequence: '', remedy: 'Dealers will tighten them.', reportDate: null, doNotRide: false,
    });
  });

  test('no recalls: NHTSA answers HTTP 400 with an empty list, which is count 0', async () => {
    fakeNhtsa(400, NO_RECALLS);
    const res = await request(app).get(`/api/recalls/${slingshotId}`).set(alice);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ count: 0, results: [] });
  });

  test('the same make, model and year is reused from the cache', async () => {
    fakeNhtsa(200, TWO_RECALLS);
    const twin = await addBike(alice, { type: 'slingshot', make: 'POLARIS', model: 'slingshot r', year: 2016 });
    await request(app).get(`/api/recalls/${slingshotId}`).set(alice).expect(200);
    const res = await request(app).get(`/api/recalls/${twin}`).set(alice).expect(200);
    expect(calls).toHaveLength(1);
    expect(res.body.count).toBe(2);
    expect(res.body.vehicle.make).toBe('POLARIS'); // this bike's own details
  });

  test('a failed lookup is not cached', async () => {
    fakeNhtsa(503, 'Service Unavailable');
    await request(app).get(`/api/recalls/${slingshotId}`).set(alice).expect(502);
    fakeNhtsa(200, TWO_RECALLS);
    const res = await request(app).get(`/api/recalls/${slingshotId}`).set(alice).expect(200);
    expect(res.body.count).toBe(2);
  });
});

describe('when NHTSA fails, the rider gets a sentence', () => {
  let logged;
  const realError = console.error;
  beforeEach(() => {
    logged = [];
    console.error = (...args) => logged.push(args.join(' '));
  });
  afterEach(() => {
    console.error = realError;
  });

  test.each([
    ['their server error', 500, { message: 'Internal Server Error' }],
    ['a 400 that is not "no recalls"', 400, { Count: 0, Message: 'Invalid modelYear' }],
    ['an HTML page', 200, '<html>Bad Gateway</html>'],
    ['JSON without a results list', 200, { Count: 3, results: 'lots' }],
    ['a results list with junk in it', 200, { Count: 1, results: [null] }],
  ])('%s: 502 with the friendly message', async (label, status, body) => {
    fakeNhtsa(status, body);
    const res = await request(app).get(`/api/recalls/${slingshotId}`).set(alice);
    expect(res.status).toBe(502);
    expect(res.body).toEqual({ message: UNAVAILABLE_MESSAGE });
    expect(logged.length).toBeGreaterThan(0); // the detail goes to the server log
  });

  test('no connection: 502', async () => {
    globalThis.fetch = async () => {
      throw new TypeError('fetch failed');
    };
    const res = await request(app).get(`/api/recalls/${slingshotId}`).set(alice);
    expect(res.status).toBe(502);
    expect(res.body).toEqual({ message: UNAVAILABLE_MESSAGE });
  });

  test('no answer within 8 seconds: 504', async () => {
    // Answers only when aborted, like a hung connection.
    let signal;
    globalThis.fetch = (url, options) =>
      new Promise((resolve, reject) => {
        signal = options.signal;
        signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      });
    const started = Date.now();
    const res = await request(app).get(`/api/recalls/${slingshotId}`).set(alice);
    expect(res.status).toBe(504);
    expect(res.body).toEqual({ message: TIMEOUT_MESSAGE });
    expect(signal.aborted).toBe(true);
    expect(Date.now() - started).toBeGreaterThanOrEqual(7900);
  }, 15_000);
});
