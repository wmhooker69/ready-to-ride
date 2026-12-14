import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../../app.js';

// Garbage found by the Postman "18 Garbage input" folder, kept here as tests.
let mongo;
process.env.JWT_SECRET = 'test-only-secret-not-used-anywhere-else';
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: 'garbage-test' });
}, 120_000);
afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

let auth;
beforeEach(async () => {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
  const res = await request(app).post('/api/auth/signup').send({ email: 'g@example.com', password: 'correct-horse-battery', displayName: 'G' }).expect(201);
  auth = { Authorization: `Bearer ${res.body.token}` };
});

describe('a list where one choice is expected is refused cleanly, with no database error text', () => {
  test.each([
    ['bike type', '/api/bikes', { type: ['trike'], make: 'Harley-Davidson', model: 'Tri Glide Ultra', year: 2023 }, 'Type must be one of'],
    ['document kind', '/api/documents', { kind: ['insurance'], title: 'Insurance', expiresOn: '2027-06-01' }, 'Kind must be one of'],
    ['event kind', '/api/events', { title: 'Ride', kind: ['bike-night'], date: '2027-05-14', time: '18:30', venue: 'v', city: 'c', state: 'NC' }, 'Choose what kind of event it is'],
  ])('%s', async (_, path, body, message) => {
    const res = await request(app).post(path).set(auth).send(body);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(new RegExp(`^${message}`));
    expect(res.body.message).not.toMatch(/Cast to|path/);
  });
});

test('signup ignores role, owner and __proto__: the account is an ordinary user', async () => {
  const res = await request(app).post('/api/auth/signup')
    .send(JSON.parse('{"email":"x@example.com","password":"correct-horse-battery","displayName":"X","role":"admin","owner":"1","__proto__":{"role":"admin"}}'))
    .expect(201);
  expect(res.body.user.role).toBe('user');
  const me = await request(app).get('/users/me').set({ Authorization: `Bearer ${res.body.token}` }).expect(200);
  expect(me.body.role).toBe('user');
});

test('operator objects never log anyone in', async () => {
  for (const body of [{ email: { $gt: '' }, password: { $gt: '' } }, { email: 'g@example.com', password: { $ne: null } }, { email: { $regex: '.*' }, password: 'correct-horse-battery' }]) {
    const res = await request(app).post('/api/auth/login').send(body);
    expect(res.status).toBe(400);
    expect(res.body).not.toHaveProperty('token');
  }
});
