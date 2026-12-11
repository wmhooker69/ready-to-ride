import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../../app.js';
import Bike from '../../models/Bike.js';
import Notification from '../../models/Notification.js';
import SeasonalSend from '../../models/SeasonalSend.js';
import User from '../../models/User.js';
import { RESEND_URL } from '../../services/mailer.js';
import { campaignFor } from '../../services/seasonal.js';
import { unsubscribeToken } from '../../services/unsubscribe.js';

// Throwaway MongoDB, and a fake fetch in place of the email service: nothing
// real is touched or sent.
let mongo;
process.env.JWT_SECRET = 'test-only-secret-not-used-anywhere-else';
const SECRET = 'test-job-secret';
const realFetch = globalThis.fetch;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: 'seasonal-test' });
  await Promise.all([SeasonalSend.init(), Notification.init()]);
}, 120_000);
afterAll(async () => {
  globalThis.fetch = realFetch;
  await mongoose.disconnect();
  await mongo?.stop();
});

let sent; // emails the fake service received
let failFor; // addresses the fake service refuses
function fakeEmailService() {
  globalThis.fetch = async (url, options) => {
    if (url !== RESEND_URL) throw new Error(`unexpected fetch ${url}`);
    const body = JSON.parse(options.body);
    if (failFor.has(body.to[0])) return new Response('{"message":"nope"}', { status: 500 });
    sent.push({ ...body, auth: options.headers.Authorization });
    return new Response(JSON.stringify({ id: `email-${sent.length}` }), { status: 200 });
  };
}

const user = (email, seasonalEmails = true, displayName = 'Rider') =>
  User.create({ email, passwordHash: 'x', displayName, seasonalEmails });
const bike = (owner, extra = {}) =>
  Bike.create({ owner: owner._id, type: 'motorcycle', make: 'Yamaha', model: 'MT-07', year: 2022, ...extra });
const run = (query = '') => request(app).post(`/api/jobs/monthly${query}`).set('x-job-secret', SECRET).set('Host', 'api.example.com').set('X-Forwarded-Proto', 'https');

beforeEach(async () => {
  process.env.JOB_SECRET = SECRET;
  process.env.RESEND_API_KEY = 'test-key';
  process.env.EMAIL_FROM = 'RideReady <reminders@example.com>';
  process.env.CLIENT_URL = 'https://app.example.com';
  delete process.env.PUBLIC_API_URL;
  sent = [];
  failFor = new Set();
  fakeEmailService();
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
});

test('campaignFor: only October 1 and March 1', () => {
  expect(campaignFor(new Date('2026-10-01T12:00:00Z'))).toEqual({ kind: 'winterize', campaign: 'winterize-2026' });
  expect(campaignFor(new Date('2027-03-01T12:00:00Z'))).toEqual({ kind: 'dewinterize', campaign: 'dewinterize-2027' });
  expect(campaignFor(new Date('2026-10-02T12:00:00Z'))).toBeNull();
  expect(campaignFor(new Date('2026-11-01T12:00:00Z'))).toBeNull();
});

describe('October 1', () => {
  test('one email per opted-in rider with bikes, listing all their bikes', async () => {
    const ann = await user('ann@example.com', true, 'Ann');
    await bike(ann, { type: 'spyder', make: 'Can-Am', model: 'Spyder RT', year: 2021, nickname: 'Red Rocket' });
    await bike(ann, { type: 'trike', make: 'Harley-Davidson', model: 'Tri Glide Ultra', year: 2023 });
    const off = await user('off@example.com', false);
    await bike(off);
    await user('nobikes@example.com', true);

    const res = await run('?date=2026-10-01').expect(200);
    expect(res.body.seasonal).toEqual({ campaign: 'winterize-2026', emailed: 1, alreadySent: 0, failed: 0, emailConfigured: true });
    expect(JSON.stringify(res.body)).not.toMatch(/@|Ann|Rocket/);

    expect(sent).toHaveLength(1);
    const [email] = sent;
    expect(email.to).toEqual(['ann@example.com']);
    expect(email.from).toBe('RideReady <reminders@example.com>');
    expect(email.auth).toBe('Bearer test-key');
    expect(email.subject).toBe('Thinking about winterizing Red Rocket and 2023 Harley-Davidson Tri Glide Ultra?');
    expect(email.html).toContain('Spyder pressures are much lower');
    expect(email.text).toContain('both rears');
    const link = `https://api.example.com/api/email/unsubscribe?u=${ann._id}&t=${unsubscribeToken(String(ann._id))}`;
    expect(email.text).toContain(link);
    expect(email.headers).toEqual({ 'List-Unsubscribe': `<${link}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });

    const record = await SeasonalSend.findOne({ user: ann._id }).lean();
    expect(record).toMatchObject({ campaign: 'winterize-2026', status: 'sent', bikeCount: 2, emailId: 'email-1' });
    const note = await Notification.findOne({ user: ann._id }).lean();
    expect(note).toMatchObject({ type: 'seasonal', level: 'info', dedupeKey: 'winterize-2026', title: email.subject, link: '/maintenance' });
    expect(note.body).not.toContain('Unsubscribe');
  });

  test('running again sends nobody a second email', async () => {
    const ann = await user('ann@example.com');
    await bike(ann);
    await run('?date=2026-10-01').expect(200);
    const res = await run('?date=2026-10-01').expect(200);
    expect(res.body.seasonal).toMatchObject({ emailed: 0, alreadySent: 1 });
    expect(sent).toHaveLength(1);
    expect(await Notification.countDocuments({ type: 'seasonal' })).toBe(1);
  });

  test("a failed send isn't recorded, so the next run retries it", async () => {
    const ann = await user('ann@example.com');
    await bike(ann);
    failFor.add('ann@example.com');
    const first = await run('?date=2026-10-01');
    expect(first.status).toBe(500);
    expect(first.body.seasonal).toMatchObject({ emailed: 0, failed: 1, reasons: { 'Email service answered 500': 1 } });
    expect(JSON.stringify(first.body)).not.toMatch(/@/);
    expect(await SeasonalSend.countDocuments()).toBe(0);
    failFor.clear();
    expect((await run('?date=2026-10-01').expect(200)).body.seasonal).toMatchObject({ emailed: 1 });
  });

  test('email not configured: nothing sent or recorded, and it says so', async () => {
    delete process.env.RESEND_API_KEY;
    const ann = await user('ann@example.com');
    await bike(ann);
    const res = await run('?date=2026-10-01').expect(200);
    expect(res.body.seasonal).toEqual({ campaign: 'winterize-2026', emailed: 0, alreadySent: 0, failed: 0, emailConfigured: false });
    expect(sent).toHaveLength(0);
    expect(await SeasonalSend.countDocuments()).toBe(0);
  });
});

describe('March 1', () => {
  test('de-winterize email with the Documents link; a new campaign each year', async () => {
    const ann = await user('ann@example.com');
    await bike(ann, { nickname: 'Blue' });
    const res = await run('?date=2027-03-01').expect(200);
    expect(res.body.seasonal).toMatchObject({ campaign: 'dewinterize-2027', emailed: 1 });
    expect(sent[0].subject).toBe("Did you winterize Blue? Here's how to de-winterize");
    expect(sent[0].html).toContain('href="https://app.example.com/documents"');
    expect((await Notification.findOne({ dedupeKey: 'dewinterize-2027' })).link).toBe('/documents');
    await run('?date=2028-03-01').expect(200);
    expect(sent).toHaveLength(2);
  });
});

test('PUBLIC_API_URL, when set, is used for the unsubscribe link', async () => {
  process.env.PUBLIC_API_URL = 'https://ready.example.org';
  const ann = await user('ann@example.com');
  await bike(ann);
  await run('?date=2026-10-01').expect(200);
  expect(sent[0].text).toContain(`Unsubscribe: https://ready.example.org/api/email/unsubscribe?u=${ann._id}&t=`);
});

describe('dry run and date override', () => {
  test('dry run: counts only, nothing sent or saved', async () => {
    const ann = await user('ann@example.com');
    await bike(ann);
    const bob = await user('bob@example.com');
    await bike(bob);
    await SeasonalSend.create({ user: bob._id, campaign: 'winterize-2026', status: 'sent' });
    const res = await run('?dryRun=true&date=2026-10-01').expect(200);
    expect(res.body).toEqual({
      dryRun: true,
      date: '2026-10-01',
      monthly: { wouldCreate: 0 },
      seasonal: { campaign: 'winterize-2026', dryRun: true, wouldEmail: 1, alreadySent: 1, emailConfigured: true },
    });
    expect(sent).toHaveLength(0);
    expect(await SeasonalSend.countDocuments()).toBe(1);
    expect(await Notification.countDocuments()).toBe(0);
  });

  test('dry run works without email configured and says so', async () => {
    delete process.env.EMAIL_FROM;
    const ann = await user('ann@example.com');
    await bike(ann);
    const res = await run('?dryRun=true&date=2027-03-01').expect(200);
    expect(res.body.seasonal).toMatchObject({ campaign: 'dewinterize-2027', wouldEmail: 1, emailConfigured: false });
  });

  test('any other day: no seasonal campaign', async () => {
    expect((await run('?dryRun=true&date=2026-10-02').expect(200)).body.seasonal).toBeNull();
    expect((await run('?date=2026-12-01').expect(200)).body).toEqual({ created: 0, seasonal: null });
  });

  test('bad options: 400', async () => {
    expect((await run('?date=2026-02-30')).body.message).toBe('date must be a real day written as YYYY-MM-DD, for example 2026-10-01');
    expect((await run('?dryRun=yes')).body.message).toBe('dryRun must be true or false');
  });

  test('still needs the secret', async () => {
    expect((await request(app).post('/api/jobs/monthly?dryRun=true&date=2026-10-01')).status).toBe(401);
  });
});

describe('unsubscribe', () => {
  const link = (u, t = unsubscribeToken(String(u))) => `/api/email/unsubscribe?u=${u}&t=${t}`;

  test('GET shows a button and changes nothing; POST turns emails off', async () => {
    const ann = await user('ann@example.com');
    const page = await request(app).get(link(ann._id)).expect(200);
    expect(page.text).toContain('Unsubscribe from seasonal emails?');
    expect(page.text).toContain('<form method="post"');
    expect((await User.findById(ann._id)).seasonalEmails).toBe(true);
    const done = await request(app).post(link(ann._id)).send('List-Unsubscribe=One-Click').expect(200);
    expect(done.text).toContain("You're unsubscribed");
    expect((await User.findById(ann._id)).seasonalEmails).toBe(false);
  });

  test("a changed or someone else's token does nothing", async () => {
    const ann = await user('ann@example.com');
    const bob = await user('bob@example.com');
    expect((await request(app).post(link(ann._id, unsubscribeToken(String(bob._id))))).status).toBe(400);
    expect((await request(app).post(link(ann._id, 'x'))).status).toBe(400);
    expect((await request(app).get('/api/email/unsubscribe')).status).toBe(400);
    expect((await User.findById(ann._id)).seasonalEmails).toBe(true);
  });

  test('after unsubscribing, the next campaign skips them', async () => {
    const ann = await user('ann@example.com');
    await bike(ann);
    await request(app).post(link(ann._id)).expect(200);
    expect((await run('?date=2026-10-01').expect(200)).body.seasonal.emailed).toBe(0);
    expect(sent).toHaveLength(0);
  });
});

describe('PUT /users/me/preferences', () => {
  test('a rider turns seasonal emails on and off; off by default', async () => {
    const signup = await request(app).post('/api/auth/signup').send({ email: 'cat@example.com', password: 'correct-horse-battery', displayName: 'Cat' }).expect(201);
    const auth = { Authorization: `Bearer ${signup.body.token}` };
    expect((await request(app).get('/users/me').set(auth)).body.seasonalEmails).toBe(false);
    expect((await request(app).put('/users/me/preferences').set(auth).send({ seasonalEmails: true }).expect(200)).body.seasonalEmails).toBe(true);
    expect((await request(app).put('/users/me/preferences').set(auth).send({ seasonalEmails: 'yes' })).body.message).toBe('seasonalEmails must be true or false (not in quotes)');
    expect((await request(app).put('/users/me/preferences').set(auth).send({ seasonalEmails: true, role: 'admin' })).status).toBe(400);
    expect((await User.findOne({ email: 'cat@example.com' })).role).toBe('user');
  });
});
