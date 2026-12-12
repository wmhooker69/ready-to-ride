import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../../app.js';
import User from '../../models/User.js';
import Bike from '../../models/Bike.js';
import Item from '../../models/Item.js';
import Task from '../../models/Task.js';

// Throwaway MongoDB: real data is never touched.
let mongo;
process.env.JWT_SECRET = 'test-only-secret-not-used-anywhere-else';

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: 'users-test' });
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

const PASSWORD = 'correct-horse-battery';

async function signUp(email) {
  const res = await request(app).post('/api/auth/signup').send({ email, password: PASSWORD, displayName: email.split('@')[0] }).expect(201);
  return { id: res.body.user.id, email, auth: { Authorization: `Bearer ${res.body.token}` } };
}

// Gives the user something in every collection they own.
async function addBelongings(user) {
  await request(app).post('/api/bikes').set(user.auth).send({ type: 'trike', make: 'Harley-Davidson', model: 'Tri Glide', year: 2023 }).expect(201);
  await Item.create({ name: 'Helmet', userId: user.id });
  await Task.create({ title: 'Oil change', userId: user.id });
}
const belongings = async (id) => ({
  bikes: await Bike.countDocuments({ owner: id }),
  items: await Item.countDocuments({ userId: id }),
  tasks: await Task.countDocuments({ userId: id }),
});

let alice;
let bob;

beforeEach(async () => {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
  alice = await signUp('alice@example.com');
  bob = await signUp('bob@example.com');
});

describe('login is required', () => {
  test.each([
    ['get', '/users'],
    ['get', '/users/me'],
    ['delete', '/users/me'],
    ['get', '/users/000000000000000000000000'],
    ['delete', '/users/000000000000000000000000'],
  ])('%s %s without a token is 401', async (method, url) => {
    const res = await request(app)[method](url);
    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/log in/i);
  });
});

describe('the old holes are closed for normal users', () => {
  test("GET /users no longer lists everyone's email: 403", async () => {
    const res = await request(app).get('/users').set(alice.auth);
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ message: 'Only admins can do that.' });
    expect(JSON.stringify(res.body)).not.toContain('bob@example.com');
  });

  test("GET /users/:id can't read another account: 403", async () => {
    const res = await request(app).get(`/users/${bob.id}`).set(alice.auth);
    expect(res.status).toBe(403);
    expect(JSON.stringify(res.body)).not.toContain('bob@example.com');
  });

  test("DELETE /users/:id can't delete another account: 403, and nothing is deleted", async () => {
    await addBelongings(bob);
    const res = await request(app).delete(`/users/${bob.id}`).set(alice.auth);
    expect(res.status).toBe(403);
    expect(await User.exists({ _id: bob.id })).toBeTruthy();
    expect(await belongings(bob.id)).toEqual({ bikes: 1, items: 1, tasks: 1 });
  });

  test('POST /users is gone (accounts come from /api/auth/signup)', async () => {
    const res = await request(app).post('/users').set(alice.auth).send({ displayName: 'Eve', email: 'eve@example.com' });
    expect(res.status).toBe(404);
    expect(await User.exists({ email: 'eve@example.com' })).toBeNull();
  });

  test("a role in the token isn't trusted: the database decides", async () => {
    // Even a token that claims admin (signed with the real secret) is refused
    // while the database says user.
    const { default: jwt } = await import('jsonwebtoken');
    const forged = jwt.sign({ email: alice.email, role: 'admin' }, process.env.JWT_SECRET, { subject: alice.id, expiresIn: '5m' });
    const res = await request(app).get('/users').set('Authorization', `Bearer ${forged}`);
    expect(res.status).toBe(403);
  });
});

describe('your own account', () => {
  test('GET /users/me returns your profile without the password hash', async () => {
    const res = await request(app).get('/users/me').set(alice.auth);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ email: 'alice@example.com', displayName: 'alice', role: 'user' });
    expect(res.body.passwordHash).toBeUndefined();
  });

  test('DELETE /users/me without a password: 400, nothing deleted', async () => {
    const res = await request(app).delete('/users/me').set(alice.auth).send({});
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message: 'Enter your password to delete your account.' });
    expect(await User.exists({ _id: alice.id })).toBeTruthy();
  });

  test('DELETE /users/me with the wrong password: 403, nothing deleted', async () => {
    const res = await request(app).delete('/users/me').set(alice.auth).send({ password: 'not-my-password' });
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ message: 'That password is not correct.' });
    expect(await User.exists({ _id: alice.id })).toBeTruthy();
  });

  test("DELETE /users/me deletes you and everything you own, and nobody else's", async () => {
    await addBelongings(alice);
    await addBelongings(bob);
    const res = await request(app).delete('/users/me').set(alice.auth).send({ password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.message).toMatch(/deleted/);
    expect(await User.exists({ _id: alice.id })).toBeNull();
    expect(await belongings(alice.id)).toEqual({ bikes: 0, items: 0, tasks: 0 });
    expect(await belongings(bob.id)).toEqual({ bikes: 1, items: 1, tasks: 1 });

    // Alice's token now belongs to a deleted account.
    const after = await request(app).get('/users/me').set(alice.auth);
    expect(after.status).toBe(401);
    expect(after.body.message).toMatch(/no longer exists/);

    // ...and every other protected route turns it away too, so nothing can
    // be read or saved for the deleted account.
    const list = await request(app).get('/api/bikes').set(alice.auth);
    expect(list.status).toBe(401);
    expect(list.body.message).toMatch(/no longer exists/);
    const add = await request(app).post('/api/bikes').set(alice.auth)
      .send({ type: 'trike', make: 'Harley-Davidson', model: 'Tri Glide', year: 2023 });
    expect(add.status).toBe(401);
    expect(await Bike.countDocuments({ owner: alice.id })).toBe(0);
  });
});

describe('admins', () => {
  beforeEach(async () => {
    await User.updateOne({ _id: alice.id }, { role: 'admin' });
  });

  test('can list accounts, without password hashes', async () => {
    const res = await request(app).get('/users').set(alice.auth);
    expect(res.status).toBe(200);
    expect(res.body.map((u) => u.email).sort()).toEqual(['alice@example.com', 'bob@example.com']);
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');
  });

  test('can read one account; a missing one is 404, a bad id 400', async () => {
    expect((await request(app).get(`/users/${bob.id}`).set(alice.auth)).body.email).toBe('bob@example.com');
    expect((await request(app).get('/users/000000000000000000000000').set(alice.auth)).status).toBe(404);
    const bad = await request(app).get('/users/not-an-id').set(alice.auth);
    expect(bad.status).toBe(400);
    expect(bad.body).toEqual({ message: 'User id is not valid' });
  });

  test("can delete another account, with everything it owns", async () => {
    await addBelongings(bob);
    const res = await request(app).delete(`/users/${bob.id}`).set(alice.auth);
    expect(res.status).toBe(200);
    expect(await User.exists({ _id: bob.id })).toBeNull();
    expect(await belongings(bob.id)).toEqual({ bikes: 0, items: 0, tasks: 0 });
  });

  test("can't delete their own account by id (that needs /users/me and a password)", async () => {
    const res = await request(app).delete(`/users/${alice.id}`).set(alice.auth);
    expect(res.status).toBe(400);
    expect(await User.exists({ _id: alice.id })).toBeTruthy();
  });

  test('losing the admin role takes effect at once, even with the same token', async () => {
    await User.updateOne({ _id: alice.id }, { role: 'user' });
    expect((await request(app).get('/users').set(alice.auth)).status).toBe(403);
  });
});
