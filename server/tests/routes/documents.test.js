import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../../app.js';
import Document from '../../models/Document.js';

// Throwaway MongoDB: never touches real data.
let mongo;
process.env.JWT_SECRET = 'test-only-secret-not-used-anywhere-else';
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: 'documents-test' });
}, 120_000);
afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

async function rider(email) {
  const res = await request(app).post('/api/auth/signup').send({ email, password: 'correct-horse-battery', displayName: 'Rider' }).expect(201);
  return { Authorization: `Bearer ${res.body.token}` };
}
async function addBike(auth) {
  const res = await request(app).post('/api/bikes').set(auth).send({ type: 'trike', make: 'Harley-Davidson', model: 'Tri Glide Ultra', year: 2023 }).expect(201);
  return res.body._id;
}
const inDays = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

let ann;
let bike;
beforeEach(async () => {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
  ann = await rider('ann@example.com');
  bike = await addBike(ann);
});
const add = (extra = {}, auth = ann) =>
  request(app).post('/api/documents').set(auth).send({ kind: 'insurance', title: 'Insurance', expiresOn: inDays(200), bike, ...extra });

describe('adding', () => {
  test('saves it with its status', async () => {
    const res = await add().expect(201);
    expect(res.body).toMatchObject({ kind: 'insurance', title: 'Insurance', expiresOn: inDays(200), bike, due: { daysLeft: 200, status: 'ok' } });
  });

  test('status: soon, urgent, expired', async () => {
    expect((await add({ expiresOn: inDays(20) })).body.due.status).toBe('soon');
    expect((await add({ expiresOn: inDays(5) })).body.due.status).toBe('urgent');
    expect((await add({ expiresOn: inDays(-1) })).body.due.status).toBe('expired');
  });

  test('not for a bike: bike null or left out', async () => {
    expect((await add({ kind: 'license', title: 'Riding license', bike: null }).expect(201)).body.bike).toBeNull();
    const { bike: _b, ...noBike } = { kind: 'license', title: 'License 2', expiresOn: inDays(9), bike };
    expect((await request(app).post('/api/documents').set(ann).send(noBike).expect(201)).body.bike).toBeNull();
  });

  test("someone else's bike: 400, nothing saved", async () => {
    const bob = await rider('bob@example.com');
    const bobBike = await addBike(bob);
    const res = await add({ bike: bobBike });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Choose one of your own bikes, or none');
    expect(await Document.countDocuments()).toBe(0);
  });

  test.each([
    [{ kind: 'passport' }, 'Kind must be one of registration, insurance, inspection, license, warranty, other'],
    [{ title: ' ' }, 'Title cannot be blank'],
    [{ expiresOn: '06/30/2027' }, 'Expiry date must be a real day written as YYYY-MM-DD, for example 2027-06-30'],
    [{ expiresOn: null }, 'Expiry date is required'],
    [{ bike: 'abc' }, 'Bike must be the id of one of your bikes, or null'],
    [{ owner: 'x' }, 'Unknown field: owner. Allowed fields are kind, title, expiresOn, bike.'],
  ])('400 for %j', async (change, message) => {
    const res = await add(change);
    expect(res.status).toBe(400);
    expect(res.body.message).toBe(message);
  });
});

describe('reading, changing, deleting', () => {
  test('list: soonest to expire first, only mine', async () => {
    await add({ title: 'Later', expiresOn: inDays(300) });
    await add({ title: 'Sooner', expiresOn: inDays(10) });
    const bob = await rider('bob@example.com');
    await add({ title: 'Bob', bike: null }, bob);
    const res = await request(app).get('/api/documents').set(ann).expect(200);
    expect(res.body.map((d) => d.title)).toEqual(['Sooner', 'Later']);
  });

  test('one, then change it, then detach its bike', async () => {
    const { body } = await add().expect(201);
    expect((await request(app).get(`/api/documents/${body._id}`).set(ann).expect(200)).body.title).toBe('Insurance');
    const res = await request(app).put(`/api/documents/${body._id}`).set(ann).send({ expiresOn: inDays(3), title: 'Insurance 2027' }).expect(200);
    expect(res.body).toMatchObject({ title: 'Insurance 2027', due: { status: 'urgent' }, bike });
    expect((await request(app).put(`/api/documents/${body._id}`).set(ann).send({ bike: null }).expect(200)).body.bike).toBeNull();
  });

  test('delete', async () => {
    const { body } = await add().expect(201);
    await request(app).delete(`/api/documents/${body._id}`).set(ann).expect(200);
    await request(app).get(`/api/documents/${body._id}`).set(ann).expect(404);
  });

  test("someone else's document: 404 for everything", async () => {
    const { body } = await add().expect(201);
    const bob = await rider('bob@example.com');
    for (const req of [
      request(app).get(`/api/documents/${body._id}`).set(bob),
      request(app).put(`/api/documents/${body._id}`).set(bob).send({ title: 'x' }),
      request(app).delete(`/api/documents/${body._id}`).set(bob),
    ]) expect((await req).status).toBe(404);
    expect((await Document.findById(body._id)).title).toBe('Insurance');
  });

  test('no login 401; bad id 400; empty PUT 400', async () => {
    expect((await request(app).get('/api/documents')).status).toBe(401);
    expect((await request(app).get('/api/documents/nope').set(ann)).body.message).toBe('Document id is not valid');
    const { body } = await add().expect(201);
    expect((await request(app).put(`/api/documents/${body._id}`).set(ann).send({})).body.message).toMatch(/^Nothing to update/);
  });
});
