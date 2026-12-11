import mongoose from 'mongoose';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../../app.js';
import User from '../../models/User.js';
import Task from '../../models/Task.js';

// Tests run against a throwaway MongoDB that lives in memory for this run
// only. It never reads MONGODB_URI, so your real data can't be touched.
let mongo;

// A secret just for tests, so they don't depend on the one in .env.
// Routes read process.env.JWT_SECRET on every request, so setting it here
// (after the imports) is early enough.
process.env.JWT_SECRET = 'test-only-secret-not-used-anywhere-else';

// The first run downloads a MongoDB binary (about 100 MB, cached after that),
// so this setup gets 2 minutes instead of Jest's default 5 seconds.
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: 'first-server-test' });
}, 120_000);

// Clear every collection between tests so each test starts empty.
afterEach(async () => {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

const PASSWORD = 'correct-horse-battery';

// Signs a user up through the real route, logs them in, and returns
// { id, token } for sending as "Authorization: Bearer <token>".
async function signUpAndLogIn(email, name = 'Test User') {
  await request(app).post('/api/auth/signup').send({ email, password: PASSWORD, displayName: name }).expect(201);
  const res = await request(app).post('/api/auth/login').send({ email, password: PASSWORD }).expect(200);
  return { id: res.body.user.id, token: res.body.token };
}

const SEVEN_DAYS = 7 * 24 * 60 * 60;
const ADA = { email: 'ada@example.com', password: PASSWORD, displayName: 'Ada' };
const signup = (body) => request(app).post('/api/auth/signup').send(body);
const login = (body) => request(app).post('/api/auth/login').send(body);

// Checks a token from the API: signed with JWT_SECRET, names this user in
// "sub", and expires exactly 7 days after it was issued.
function expectValidToken(token, userId) {
  const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  expect(payload.sub).toBe(userId);
  expect(payload.exp - payload.iat).toBe(SEVEN_DAYS);
  return payload;
}

describe('POST /api/auth/signup', () => {
  it('creates a user, stores a cost-12 bcrypt hash, and returns a 7-day token', async () => {
    const res = await signup(ADA);

    expect(res.status).toBe(201);
    expect(res.body.user).toEqual({ id: expect.any(String), email: 'ada@example.com', displayName: 'Ada', role: 'user' });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|correct-horse/);
    expectValidToken(res.body.token, res.body.user.id);

    // Look at what was actually saved, not just what the route said.
    const saved = await User.findById(res.body.user.id);
    expect(saved.passwordHash).not.toBe(PASSWORD);
    expect(saved.passwordHash).toMatch(/^\$2[aby]\$12\$/); // bcrypt, cost factor 12
    expect(await bcrypt.compare(PASSWORD, saved.passwordHash)).toBe(true);
  });

  it('stores the email trimmed and lowercase, and the display name trimmed', async () => {
    const res = await signup({ ...ADA, email: '  Ada@Example.COM ', displayName: '  Ada L. ' }).expect(201);
    expect(res.body.user).toMatchObject({ email: 'ada@example.com', displayName: 'Ada L.' });
  });

  it('ignores a role in the body, so nobody can sign up as an admin', async () => {
    const res = await signup({ ...ADA, role: 'admin' }).expect(201);
    expect(res.body.user.role).toBe('user');
  });

  it('returns 409 { message } for an email that is already registered, in any capitals', async () => {
    await signup(ADA).expect(201);
    const res = await signup({ ...ADA, email: 'ADA@example.com' });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ message: 'Email already registered.' });
    expect(await User.countDocuments()).toBe(1);
  });

  it.each([
    [{ ...ADA, email: undefined }, 'Email is required'],
    [{ ...ADA, email: '' }, 'Email is required'],
    [{ ...ADA, email: 42 }, 'Email must be text'],
    [{ ...ADA, email: 'not-an-email' }, 'Email must be a valid email address, for example ada@example.com'],
    [{ ...ADA, email: 'ada@example' }, 'Email must be a valid email address, for example ada@example.com'],
    [{ ...ADA, password: undefined }, 'Password is required'],
    [{ ...ADA, password: 12345678 }, 'Password must be text, in quotes'],
    [{ ...ADA, password: 'short' }, 'Password must be at least 8 characters long (yours has 5).'],
    [{ ...ADA, password: 'x'.repeat(73) }, 'Password must be 72 characters or fewer'],
    [{ ...ADA, displayName: undefined }, 'Display name is required'],
    [{ ...ADA, displayName: '   ' }, 'Display name cannot be blank'],
    [{ ...ADA, displayName: ['Ada'] }, 'Display name must be text'],
    [{ ...ADA, displayName: 'x'.repeat(101) }, 'Display name must be 100 characters or fewer'],
  ])('returns 400 { message } for %j', async (body, message) => {
    const res = await signup(body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message });
    expect(await User.countDocuments()).toBe(0);
  });

  it('reports the first field with a problem when several are wrong', async () => {
    const res = await signup({ email: 'nope', password: 'short' });
    expect(res.body).toEqual({ message: 'Email must be a valid email address, for example ada@example.com' });
  });

  it('returns 400 { message } for a body that is not valid JSON', async () => {
    const res = await request(app).post('/api/auth/signup').set('Content-Type', 'application/json').send('{"email": ');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message: 'Request body is not valid JSON. Check for missing quotes, commas, or brackets.' });
  });
});

describe('POST /api/auth/login', () => {
  beforeEach(async () => {
    await signup(ADA).expect(201);
  });

  it('returns 200, the user and a 7-day token for the right email and password', async () => {
    const res = await login({ email: 'ada@example.com', password: PASSWORD });

    expect(res.status).toBe(200);
    expect(res.body.user).toEqual({ id: expect.any(String), email: 'ada@example.com', displayName: 'Ada', role: 'user' });
    const payload = expectValidToken(res.body.token, res.body.user.id);
    expect(payload.email).toBe('ada@example.com');
    expect(payload.role).toBe('user');
  });

  it('accepts the email in any capitals, with spaces around it', async () => {
    await login({ email: '  ADA@example.com ', password: PASSWORD }).expect(200);
  });

  it.each([
    ['a wrong password', { email: 'ada@example.com', password: 'wrong-password' }],
    ['an email with no account', { email: 'nobody@example.com', password: PASSWORD }],
  ])('returns the same 401 { message } and no token for %s', async (label, body) => {
    const res = await login(body);

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ message: 'Invalid email or password.' });
  });

  it.each([
    [{ password: PASSWORD }, 'Email is required'],
    [{ email: 'ada@example.com' }, 'Password is required'],
    [{ email: 'not-an-email', password: PASSWORD }, 'Email must be a valid email address, for example ada@example.com'],
    // Query tricks: an object instead of text must never match a user.
    [{ email: { $ne: '' }, password: PASSWORD }, 'Email must be text'],
    [{ email: 'ada@example.com', password: { $ne: '' } }, 'Password must be text, in quotes'],
  ])('returns 400 { message } for %j', async (body, message) => {
    const res = await login(body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message });
  });
});

describe('auth middleware', () => {
  // Any protected route will do; GET /api/bikes needs a token.
  const getBikes = (header) => {
    const req = request(app).get('/api/bikes');
    return header === undefined ? req : req.set('Authorization', header);
  };

  it('lets a valid Bearer token through and uses its user id', async () => {
    const { token, user } = (await signup({ ...ADA, email: 'bea@example.com' }).expect(201)).body;

    const res = await getBikes(`Bearer ${token}`);
    expect(res.status).toBe(200);

    // req.userId is the token's user: a bike created now belongs to them.
    const created = await request(app)
      .post('/api/bikes')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'trike', make: 'Can-Am', model: 'Ryker', year: 2024 })
      .expect(201);
    expect(created.body.owner).toBe(user.id);
  });

  it.each([
    ['no header', undefined, 'You need to log in first. Send your token in the Authorization header as "Bearer <token>".'],
    ['a header that is not "Bearer <token>"', 'Token abc', 'The Authorization header must look like "Bearer <token>".'],
    ['a token that is not a real JWT', 'Bearer not-a-real-token', 'Your login token is not valid. Please log in again.'],
    ['a token signed with a different secret', `Bearer ${jwt.sign({}, 'some-other-secret', { subject: '6b1a00000000000000000000' })}`, 'Your login token is not valid. Please log in again.'],
    ['a token with no user id', `Bearer ${jwt.sign({ email: 'a@b.co' }, process.env.JWT_SECRET)}`, 'Your login token is not valid. Please log in again.'],
  ])('returns 401 { message } for %s', async (label, header, message) => {
    const res = await getBikes(header);

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ message });
  });

  it('returns 401 { message } for an expired token', async () => {
    const expired = jwt.sign({}, process.env.JWT_SECRET, { subject: '6b1a00000000000000000000', expiresIn: -10 });
    const res = await getBikes(`Bearer ${expired}`);

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ message: 'Your login has expired. Please log in again.' });
  });
});

describe('central error handler', () => {
  it('returns 404 { message } for an endpoint that does not exist', async () => {
    const res = await request(app).get('/api/nothing-here');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: 'No endpoint matches GET /api/nothing-here' });
  });

  it('the old /signup and /login paths are gone', async () => {
    await request(app).post('/signup').send(ADA).expect(404);
    await request(app).post('/login').send(ADA).expect(404);
  });
});

describe('protected routes', () => {
  it('GET /tasks with no Authorization header returns 401', async () => {
    const res = await request(app).get('/tasks');

    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/log in/i);
  });

  it("returns 404 when user B deletes user A's task, and the task survives", async () => {
    const userA = await signUpAndLogIn('a@example.com', 'User A');
    const userB = await signUpAndLogIn('b@example.com', 'User B');

    const created = await request(app)
      .post('/tasks')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ title: "A's task" });
    expect(created.status).toBe(201);
    expect(created.body.userId).toBe(userA.id);

    const res = await request(app)
      .delete(`/tasks/${created.body._id}`)
      .set('Authorization', `Bearer ${userB.token}`);

    // 404, like a task that doesn't exist: B isn't even told it's there.
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: 'Task not found' });

    // The 404 must mean nothing was written: the task is still there, unchanged.
    const stillThere = await Task.findById(created.body._id);
    expect(stillThere).not.toBeNull();
    expect(stillThere.title).toBe("A's task");
    expect(stillThere.userId.toString()).toBe(userA.id);
  });
});
