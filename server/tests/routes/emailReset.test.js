import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../../app.js';
import User from '../../models/User.js';
import { RESEND_URL } from '../../services/mailer.js';

// Throwaway MongoDB, and a fake email service: nothing real is touched or sent.
let mongo;
process.env.JWT_SECRET = 'test-only-secret-not-used-anywhere-else';
const realFetch = globalThis.fetch;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: 'email-reset-test' });
}, 120_000);
afterAll(async () => {
  globalThis.fetch = realFetch;
  await mongoose.disconnect();
  await mongo?.stop();
});

let sent;
const PASSWORD = 'correct-horse-battery';
const NEW_PASSWORD = 'brand-new-password-9';
const flush = () => new Promise((r) => setTimeout(r, 20));
const linkToken = (email) => new URL(email.text.match(/https?:\/\/\S+/)[0]).searchParams.get('token');

beforeEach(async () => {
  Object.assign(process.env, { RESEND_API_KEY: 'test-key', EMAIL_FROM: 'RideReady <r@example.com>', CLIENT_URL: 'https://app.example.com' });
  delete process.env.TWILIO_VERIFY_SERVICE_SID;
  sent = [];
  globalThis.fetch = async (url, options) => {
    if (url !== RESEND_URL) throw new Error(`unexpected fetch ${url}`);
    sent.push(JSON.parse(options.body));
    return new Response('{"id":"e1"}', { status: 200 });
  };
  await User.deleteMany({});
});

const signup = () => request(app).post('/api/auth/signup').send({ email: 'ann@example.com', password: PASSWORD, displayName: 'Ann' }).expect(201);
const forgot = (email = 'ann@example.com') => request(app).post('/api/auth/forgot-password-email').send({ email });

test('reset-options says what this server can do', async () => {
  expect((await request(app).get('/api/auth/reset-options').expect(200)).body).toEqual({ email: true, sms: false });
  delete process.env.EMAIL_FROM;
  expect((await request(app).get('/api/auth/reset-options')).body).toEqual({ email: false, sms: false });
});

test('the whole flow: email, link, new password, logged in, old logins ended, link used up', async () => {
  const first = await signup();
  const res = await forgot(' ANN@example.com ').expect(200);
  expect(res.body.message).toMatch(/we've sent it a link/);
  await flush();
  expect(sent).toHaveLength(1);
  expect(sent[0].to).toEqual(['ann@example.com']);
  expect(sent[0].subject).toBe('Reset your RideReady password');
  expect(sent[0].text).toMatch(/^Hi Ann,/);
  expect(sent[0].text).toContain('https://app.example.com/reset-password?token=');
  const token = linkToken(sent[0]);

  // Only a hash is stored.
  const stored = await User.findOne({ email: 'ann@example.com' }).lean();
  expect(stored.resetTokenHash).toHaveLength(64);
  expect(stored.resetTokenHash).not.toBe(token);

  const reset = await request(app).post('/api/auth/reset-password-email').send({ token, password: NEW_PASSWORD }).expect(200);
  expect(reset.body.user.email).toBe('ann@example.com');
  await request(app).get('/users/me').set('Authorization', `Bearer ${reset.body.token}`).expect(200);
  expect((await request(app).get('/users/me').set('Authorization', `Bearer ${first.body.token}`)).status).toBe(401);
  await request(app).post('/api/auth/login').send({ email: 'ann@example.com', password: NEW_PASSWORD }).expect(200);

  // Used once: gone.
  const again = await request(app).post('/api/auth/reset-password-email').send({ token, password: 'another-password-1' });
  expect(again.status).toBe(400);
  expect(again.body.message).toBe('This reset link has expired or was already used. Ask for a new one.');
});

test('unknown email: same reply, no email', async () => {
  await signup();
  const known = await forgot().expect(200);
  const unknown = await forgot('nobody@example.com').expect(200);
  expect(unknown.body).toEqual(known.body);
  await flush();
  expect(sent).toHaveLength(1);
});

test('an expired link is refused', async () => {
  await signup();
  await forgot();
  await flush();
  const token = linkToken(sent[0]);
  await User.updateOne({ email: 'ann@example.com' }, { resetTokenExpires: new Date(Date.now() - 1000) });
  expect((await request(app).post('/api/auth/reset-password-email').send({ token, password: NEW_PASSWORD })).status).toBe(400);
  await request(app).post('/api/auth/login').send({ email: 'ann@example.com', password: PASSWORD }).expect(200);
});

test('asking again replaces the earlier link', async () => {
  await signup();
  await forgot();
  await forgot();
  await flush();
  const [older, newer] = sent.map(linkToken);
  expect((await request(app).post('/api/auth/reset-password-email').send({ token: older, password: NEW_PASSWORD })).status).toBe(400);
  await request(app).post('/api/auth/reset-password-email').send({ token: newer, password: NEW_PASSWORD }).expect(200);
});

test('made-up token, short password, bad email', async () => {
  await signup();
  expect((await request(app).post('/api/auth/reset-password-email').send({ token: 'x'.repeat(43), password: NEW_PASSWORD })).status).toBe(400);
  expect((await request(app).post('/api/auth/reset-password-email').send({ token: 'x'.repeat(43), password: 'short' })).body.message).toMatch(/at least 8 characters/);
  expect((await forgot('not-an-email')).body.message).toMatch(/valid email address/);
});

test('email not set up: 503', async () => {
  delete process.env.RESEND_API_KEY;
  const res = await forgot();
  expect(res.status).toBe(503);
  expect(res.body.message).toBe("Resetting a password by email isn't set up on this server yet.");
});

test('a failed send is logged, not shown', async () => {
  await signup();
  globalThis.fetch = async () => new Response('{}', { status: 403 });
  const errors = jest.spyOn(console, 'error').mockImplementation(() => {});
  await forgot().expect(200);
  await flush();
  expect(errors).toHaveBeenCalledWith('Reset email not sent:', 'Email service answered 403');
  errors.mockRestore();
});

test("the reply and /users/me never show the reset hash", async () => {
  const { body } = await signup();
  await forgot();
  const me = await request(app).get('/users/me').set('Authorization', `Bearer ${body.token}`).expect(200);
  expect(me.body).not.toHaveProperty('resetTokenHash');
  expect(me.body).not.toHaveProperty('resetTokenExpires');
});

describe('PUT /users/me/password (logged in)', () => {
  test('change it: this device stays in with a new token, others are logged out', async () => {
    const { body } = await signup();
    const other = await request(app).post('/api/auth/login').send({ email: 'ann@example.com', password: PASSWORD }).expect(200);
    const res = await request(app).put('/users/me/password').set('Authorization', `Bearer ${body.token}`)
      .send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD }).expect(200);
    await request(app).get('/users/me').set('Authorization', `Bearer ${res.body.token}`).expect(200);
    expect((await request(app).get('/users/me').set('Authorization', `Bearer ${other.body.token}`)).status).toBe(401);
    await request(app).post('/api/auth/login').send({ email: 'ann@example.com', password: NEW_PASSWORD }).expect(200);
  });

  test('wrong current password, short new one, extra fields', async () => {
    const { body } = await signup();
    const auth = { Authorization: `Bearer ${body.token}` };
    expect((await request(app).put('/users/me/password').set(auth).send({ currentPassword: 'nope-nope', newPassword: NEW_PASSWORD })).body.message).toBe('Your current password is not correct.');
    expect((await request(app).put('/users/me/password').set(auth).send({ currentPassword: PASSWORD, newPassword: 'short' })).body.message).toBe('New password must be at least 8 characters long');
    expect((await request(app).put('/users/me/password').set(auth).send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD, role: 'admin' })).status).toBe(400);
  });
});
