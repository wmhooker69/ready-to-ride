import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../../app.js';
import User from '../../models/User.js';
import { VERIFY_BASE } from '../../services/sms.js';
import { normalizePhone } from '../../utils/phone.js';

// Throwaway MongoDB, and a fake Twilio Verify in place of the real one:
// nothing real is touched and no texts are sent.
let mongo;
process.env.JWT_SECRET = 'test-only-secret-not-used-anywhere-else';
const realFetch = globalThis.fetch;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: 'reset-test' });
  await User.init();
}, 120_000);
afterAll(async () => {
  globalThis.fetch = realFetch;
  await mongoose.disconnect();
  await mongo?.stop();
});

let texts; // { to } for each code "sent"
let validCode; // what the fake Twilio accepts
let checkStatus; // HTTP status the fake check answers
function fakeTwilio() {
  globalThis.fetch = async (url, options) => {
    const service = `${VERIFY_BASE}/VA_test_service`;
    const form = new URLSearchParams(options.body);
    expect(options.headers.Authorization).toBe(`Basic ${Buffer.from('AC_test:secret_token').toString('base64')}`);
    if (url === `${service}/Verifications`) {
      texts.push({ to: form.get('To'), channel: form.get('Channel') });
      return new Response(JSON.stringify({ status: 'pending' }), { status: 201 });
    }
    if (url === `${service}/VerificationCheck`) {
      if (checkStatus !== 200) return new Response('{}', { status: checkStatus });
      const ok = form.get('Code') === validCode;
      return new Response(JSON.stringify({ status: ok ? 'approved' : 'pending' }), { status: 200 });
    }
    throw new Error(`unexpected fetch ${url}`);
  };
}

const PASSWORD = 'correct-horse-battery';
const NEW_PASSWORD = 'brand-new-password-9';
const signup = (extra = {}) =>
  request(app).post('/api/auth/signup').send({ email: 'ann@example.com', password: PASSWORD, displayName: 'Ann', ...extra });
const flush = () => new Promise((r) => setImmediate(r));

beforeEach(async () => {
  Object.assign(process.env, { TWILIO_ACCOUNT_SID: 'AC_test', TWILIO_AUTH_TOKEN: 'secret_token', TWILIO_VERIFY_SERVICE_SID: 'VA_test_service' });
  texts = [];
  validCode = '123456';
  checkStatus = 200;
  fakeTwilio();
  await User.deleteMany({});
});

describe('normalizePhone', () => {
  test.each([
    ['910-555-1234', '+19105551234'],
    ['(910) 555 1234', '+19105551234'],
    ['1 910 555 1234', '+19105551234'],
    ['+1 910.555.1234', '+19105551234'],
    ['+44 7700 900123', '+447700900123'],
  ])('%s → %s', (input, out) => expect(normalizePhone(input)).toBe(out));

  test.each(['', '555-1234', '010-555-1234', '910-155-1234', '+0 123 4567', 'call me', '910-555-1234 ext 5', '+1 010 555 1234', 42])(
    '%s is refused', (input) => expect(normalizePhone(input)).toBeNull());
});

describe('phone at signup', () => {
  test('optional; stored in one form; shown on /users/me', async () => {
    const res = await signup({ phone: '(910) 555-1234' }).expect(201);
    const me = await request(app).get('/users/me').set('Authorization', `Bearer ${res.body.token}`).expect(200);
    expect(me.body.phone).toBe('+19105551234');
    expect(me.body).not.toHaveProperty('tokenVersion');
    await request(app).post('/api/auth/signup').send({ email: 'bo@example.com', password: PASSWORD, displayName: 'Bo' }).expect(201);
    await request(app).post('/api/auth/signup').send({ email: 'cy@example.com', password: PASSWORD, displayName: 'Cy', phone: '' }).expect(201);
  });

  test('a bad number, or one already used: clear message', async () => {
    expect((await signup({ phone: '555-1234' })).body.message).toMatch(/^Enter a mobile number like 910-555-1234/);
    await signup({ phone: '910-555-1234' }).expect(201);
    const dup = await request(app).post('/api/auth/signup').send({ email: 'bo@example.com', password: PASSWORD, displayName: 'Bo', phone: '+1 910 555 1234' });
    expect(dup.status).toBe(409);
    expect(dup.body.message).toBe('That phone number is already on another account.');
  });
});

describe('forgot password → reset', () => {
  test('the whole flow: text, code, new password, logged in, old logins ended', async () => {
    const first = await signup({ phone: '910-555-1234' }).expect(201);
    const oldToken = first.body.token;

    const sent = await request(app).post('/api/auth/forgot-password').send({ phone: '(910) 555-1234' }).expect(200);
    expect(sent.body.message).toMatch(/we've texted it a 6-digit code/);
    await flush();
    expect(texts).toEqual([{ to: '+19105551234', channel: 'sms' }]);

    const reset = await request(app).post('/api/auth/reset-password').send({ phone: '910 555 1234', code: '123456', password: NEW_PASSWORD }).expect(200);
    expect(reset.body.user.email).toBe('ann@example.com');
    expect(reset.body.user).not.toHaveProperty('passwordHash');
    await request(app).get('/users/me').set('Authorization', `Bearer ${reset.body.token}`).expect(200);

    // The old login (e.g. on a lost phone) no longer works.
    const old = await request(app).get('/users/me').set('Authorization', `Bearer ${oldToken}`);
    expect(old.status).toBe(401);
    expect(old.body.message).toBe('Your password was changed. Please log in again.');

    // Old password out, new one in.
    await request(app).post('/api/auth/login').send({ email: 'ann@example.com', password: PASSWORD }).expect(401);
    await request(app).post('/api/auth/login').send({ email: 'ann@example.com', password: NEW_PASSWORD }).expect(200);
  });

  test('unknown number: the same reply, and no text sent', async () => {
    await signup({ phone: '910-555-1234' });
    const res = await request(app).post('/api/auth/forgot-password').send({ phone: '910-555-9999' }).expect(200);
    const known = await request(app).post('/api/auth/forgot-password').send({ phone: '910-555-1234' }).expect(200);
    expect(res.body).toEqual(known.body);
    await flush();
    expect(texts.map((t) => t.to)).toEqual(['+19105551234']);
  });

  test('a text-service failure is not revealed', async () => {
    await signup({ phone: '910-555-1234' });
    globalThis.fetch = async () => new Response('{}', { status: 500 });
    const errors = jest.spyOn(console, 'error').mockImplementation(() => {});
    await request(app).post('/api/auth/forgot-password').send({ phone: '910-555-1234' }).expect(200);
    await flush();
    expect(errors).toHaveBeenCalledWith('Reset code not sent:', 'Text service answered 500');
    errors.mockRestore();
  });

  test('wrong code, expired code, or no account: one message, nothing changes', async () => {
    await signup({ phone: '910-555-1234' });
    const BAD = "That code isn't right, or it has expired. Check the text, or ask for a new code.";
    expect((await request(app).post('/api/auth/reset-password').send({ phone: '910-555-1234', code: '000000', password: NEW_PASSWORD }).expect(400)).body.message).toBe(BAD);
    checkStatus = 404; // Twilio: no code waiting (expired, used up, too many tries)
    expect((await request(app).post('/api/auth/reset-password').send({ phone: '910-555-1234', code: '123456', password: NEW_PASSWORD }).expect(400)).body.message).toBe(BAD);
    checkStatus = 200;
    expect((await request(app).post('/api/auth/reset-password').send({ phone: '910-555-0000', code: '123456', password: NEW_PASSWORD }).expect(400)).body.message).toBe(BAD);
    await request(app).post('/api/auth/login').send({ email: 'ann@example.com', password: PASSWORD }).expect(200);
  });

  test('the new password follows the signup rules; a code must be digits', async () => {
    await signup({ phone: '910-555-1234' });
    expect((await request(app).post('/api/auth/reset-password').send({ phone: '910-555-1234', code: '123456', password: 'short' })).body.message).toMatch(/at least 8 characters/);
    expect((await request(app).post('/api/auth/reset-password').send({ phone: '910-555-1234', code: 'abc', password: NEW_PASSWORD })).body.message).toBe('The code is the 6 digits in the text message');
    expect((await request(app).post('/api/auth/forgot-password').send({})).body.message).toBe('Enter the mobile number on your account');
  });

  test('not set up on this server: 503 with a plain message', async () => {
    delete process.env.TWILIO_VERIFY_SERVICE_SID;
    const res = await request(app).post('/api/auth/forgot-password').send({ phone: '910-555-1234' });
    expect(res.status).toBe(503);
    expect(res.body.message).toBe("Resetting a password by text isn't set up on this server yet.");
    expect((await request(app).post('/api/auth/reset-password').send({ phone: '910-555-1234', code: '123456', password: NEW_PASSWORD })).status).toBe(503);
  });
});

describe('PUT /users/me/phone', () => {
  test('add, change and remove with your password', async () => {
    const { body } = await signup();
    const auth = { Authorization: `Bearer ${body.token}` };
    expect((await request(app).put('/users/me/phone').set(auth).send({ phone: '910-555-1234', password: 'wrong-password' })).status).toBe(403);
    expect((await request(app).put('/users/me/phone').set(auth).send({ phone: '910-555-1234', password: PASSWORD }).expect(200)).body.phone).toBe('+19105551234');
    expect((await request(app).put('/users/me/phone').set(auth).send({ phone: '12', password: PASSWORD })).body.message).toMatch(/^Enter a mobile number/);
    expect((await request(app).put('/users/me/phone').set(auth).send({ phone: '', password: PASSWORD }).expect(200)).body).not.toHaveProperty('phone');
    expect((await request(app).put('/users/me/phone').set(auth).send({ phone: '910-555-1234', password: PASSWORD, role: 'admin' })).status).toBe(400);
  });

  test("someone else's number: 409", async () => {
    await signup({ phone: '910-555-1234' });
    const bo = await request(app).post('/api/auth/signup').send({ email: 'bo@example.com', password: PASSWORD, displayName: 'Bo' });
    const res = await request(app).put('/users/me/phone').set('Authorization', `Bearer ${bo.body.token}`).send({ phone: '9105551234', password: PASSWORD });
    expect(res.status).toBe(409);
    expect(res.body.message).toBe('That phone number is already on another account.');
  });
});
