import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../../app.js';
import Event, { backfillEventEnds } from '../../models/Event.js';
import User from '../../models/User.js';
import { MAX_UPCOMING_PER_RIDER } from '../../routes/events.js';

// Throwaway MongoDB: never touches real data.
let mongo;
process.env.JWT_SECRET = 'test-only-secret-not-used-anywhere-else';
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: 'events-test' });
}, 120_000);
afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

const day = (offset) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);
async function rider(email) {
  const res = await request(app).post('/api/auth/signup').send({ email, password: 'correct-horse-battery', displayName: 'Rider' }).expect(201);
  return { auth: { Authorization: `Bearer ${res.body.token}` }, id: res.body.user.id };
}
const good = (extra = {}) => ({
  title: 'Thursday Bike Night', kind: 'bike-night', date: day(7), time: '18:30',
  venue: 'Main Street Grill', city: 'Fayetteville', state: 'nc', link: 'https://example.com/bike-night', ...extra,
});

let ann;
let bob;
beforeEach(async () => {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
  ann = await rider('ann@example.com');
  bob = await rider('bob@example.com');
});

test('post, then anyone can see it, with no poster details', async () => {
  const created = await request(app).post('/api/events').set(ann.auth).send(good()).expect(201);
  expect(created.body).toMatchObject({ title: 'Thursday Bike Night', state: 'NC', date: day(7), time: '18:30' });
  const list = await request(app).get('/api/events').expect(200);
  expect(list.body).toHaveLength(1);
  expect(Object.keys(list.body[0]).sort()).toEqual(['_id', 'city', 'date', 'kind', 'link', 'state', 'time', 'title', 'venue']);
});

test('soonest first, filtered by state, past events gone', async () => {
  await request(app).post('/api/events').set(ann.auth).send(good({ title: 'Later', date: day(20) })).expect(201);
  await request(app).post('/api/events').set(ann.auth).send(good({ title: 'Sooner', date: day(2), state: 'SC' })).expect(201);
  await request(app).post('/api/events').set(ann.auth).send(good({ title: 'Anniversary', kind: 'anniversary', date: day(5) })).expect(201);
  await Event.create({ owner: ann.id, title: 'Old', kind: 'other', date: new Date(Date.now() - 10 * 864e5), venue: 'x', city: 'y', state: 'NC' });
  expect((await request(app).get('/api/events')).body.map((e) => e.title)).toEqual(['Sooner', 'Anniversary', 'Later']);
  expect((await request(app).get('/api/events?state=nc')).body.map((e) => e.title)).toEqual(['Anniversary', 'Later']);
  expect((await request(app).get('/api/events?state=ZZ')).body.message).toBe('state must be a US state code, for example ?state=NC');
});

test('checks: required fields, real future date, https link, state, no extra fields', async () => {
  const msg = async (body) => (await request(app).post('/api/events').set(ann.auth).send(body)).body.message;
  expect(await msg(good({ title: '  ' }))).toBe('Event name is required');
  expect(await msg(good({ kind: 'party' }))).toBe('Choose what kind of event it is');
  expect(await msg(good({ date: day(-3) }))).toBe('The date has already passed');
  expect(await msg(good({ date: '2027-02-30' }))).toBe('That date does not exist');
  expect(await msg(good({ date: day(900) }))).toBe('The date must be within the next two years');
  expect(await msg(good({ time: '7pm' }))).toBe('Time must look like 18:30');
  expect(await msg(good({ state: 'XX' }))).toBe('Choose a state');
  expect(await msg(good({ link: 'javascript:alert(1)' }))).toBe('Link must be a web address starting with https://');
  expect(await msg(good({ owner: bob.id }))).toBe('Send only title, kind, date, time, venue, city, state and link.');
  expect(await msg(good({ time: '' }))).toBe('Choose a start time');
  expect(await msg(good({ time: undefined }))).toBe('Choose a start time');
  await request(app).post('/api/events').set(ann.auth).send(good({ link: '' })).expect(201);
});

test('posting needs a login; reading does not', async () => {
  expect((await request(app).post('/api/events').send(good())).status).toBe(401);
  await request(app).get('/api/events').expect(200);
});

test('delete your own; not someone else\'s (404); admins can', async () => {
  const e = (await request(app).post('/api/events').set(ann.auth).send(good()).expect(201)).body;
  expect((await request(app).delete(`/api/events/${e._id}`).set(bob.auth)).status).toBe(404);
  await request(app).delete(`/api/events/${e._id}`).set(ann.auth).expect(200);
  const e2 = (await request(app).post('/api/events').set(ann.auth).send(good()).expect(201)).body;
  await User.updateOne({ _id: bob.id }, { role: 'admin' });
  await request(app).delete(`/api/events/${e2._id}`).set(bob.auth).expect(200);
  expect(await Event.countDocuments()).toBe(0);
});

test('mine lists only yours', async () => {
  await request(app).post('/api/events').set(ann.auth).send(good()).expect(201);
  await request(app).post('/api/events').set(bob.auth).send(good({ title: 'Bob ride', kind: 'group-ride' })).expect(201);
  expect((await request(app).get('/api/events/mine').set(ann.auth)).body.map((e) => e.title)).toEqual(['Thursday Bike Night']);
});

test(`at most ${MAX_UPCOMING_PER_RIDER} upcoming per rider`, async () => {
  await Event.insertMany(Array.from({ length: MAX_UPCOMING_PER_RIDER }, (_, i) => ({
    owner: ann.id, title: `E${i}`, kind: 'other', date: new Date(Date.now() + (i + 1) * 864e5), venue: 'v', city: 'c', state: 'NC',
  })));
  const res = await request(app).post('/api/events').set(ann.auth).send(good());
  expect(res.status).toBe(429);
});

test('deleting an account deletes its events', async () => {
  await request(app).post('/api/events').set(ann.auth).send(good()).expect(201);
  await request(app).delete('/users/me').set(ann.auth).send({ password: 'correct-horse-battery' }).expect(200);
  expect(await Event.countDocuments()).toBe(0);
});

test('no profanity, slurs or insults in any text field; real names pass', async () => {
  const msg = (field) => `${field}: Please keep it friendly: no profanity, slurs or insults.`;
  for (const [extra, field] of [
    [{ title: 'Sh1t show ride' }, 'Event name'],
    [{ title: 'F*ck it Friday' }, 'Event name'],
    [{ title: 'No idiots allowed' }, 'Event name'],
    [{ venue: 'Dumbass Saloon' }, 'Place'],
    [{ city: 'fuuuck' }, 'City'],
    [{ link: 'https://example.com/bitch-ride' }, 'Link'],
  ]) {
    const res = await request(app).post('/api/events').set(ann.auth).send(good(extra));
    expect(res.status).toBe(400);
    expect(res.body.message).toBe(msg(field));
  }
  expect(await Event.countDocuments()).toBe(0);
  for (const venue of ["Dick's Sporting Goods", 'Cockburn Harley-Davidson', 'Shitake Grill', 'Hancock County Fairgrounds']) {
    await request(app).post('/api/events').set(ann.auth).send(good({ venue, city: 'Middlesex' })).expect(201);
  }
});

// "Now minus/plus some minutes" as the date and time on North Carolina's
// clocks, the way a rider there would type it.
function ncClock(minutesFromNow) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(Date.now() + minutesFromNow * 60_000).map((p) => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

describe('an event leaves the list once its date and start time pass', () => {
  test('started an hour ago: gone from the list and from "mine"; starting in an hour: still listed', async () => {
    const started = ncClock(-60);
    const soon = ncClock(60);
    await Event.create({ owner: ann.id, title: 'Started', kind: 'bike-night', date: new Date(`${started.date}T00:00:00Z`), time: started.time, venue: 'v', city: 'c', state: 'NC' });
    await Event.create({ owner: ann.id, title: 'Soon', kind: 'bike-night', date: new Date(`${soon.date}T00:00:00Z`), time: soon.time, venue: 'v', city: 'c', state: 'NC' });
    expect((await request(app).get('/api/events')).body.map((e) => e.title)).toEqual(['Soon']);
    expect((await request(app).get('/api/events/mine').set(ann.auth)).body.map((e) => e.title)).toEqual(['Soon']);
  });

  test('posting one whose start time has already gone by is refused', async () => {
    const res = await request(app).post('/api/events').set(ann.auth).send(good(ncClock(-60)));
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('That time has already passed');
    await request(app).post('/api/events').set(ann.auth).send(good(ncClock(60))).expect(201);
  });

  test('endsAt is stored but never shown, and MongoDB deletes the event when it passes (TTL index)', async () => {
    const e = (await request(app).post('/api/events').set(ann.auth).send(good({ date: '2027-01-09', time: '18:30' }))).body;
    expect(e.endsAt).toBeUndefined();
    expect((await Event.findById(e._id)).endsAt.toISOString()).toBe('2027-01-09T23:30:00.000Z');
    await Event.syncIndexes();
    const ttl = (await Event.collection.indexes()).find((i) => i.key.endsAt === 1);
    expect(ttl.expireAfterSeconds).toBe(0);
  });

  test('older events without endsAt get one at start-up; past ones then stay off the list', async () => {
    await Event.collection.insertMany([
      { owner: ann.id, title: 'Old', kind: 'other', date: new Date('2026-01-01T00:00:00Z'), time: '', venue: 'v', city: 'c', state: 'NC' },
      { owner: ann.id, title: 'Future', kind: 'other', date: new Date(`${day(30)}T00:00:00Z`), time: '', venue: 'v', city: 'c', state: 'NC' },
    ]);
    expect(await backfillEventEnds()).toBe(2);
    expect(await Event.countDocuments({ endsAt: { $exists: false } })).toBe(0);
    expect(await backfillEventEnds()).toBe(0);
    expect((await request(app).get('/api/events')).body.map((e) => e.title)).toEqual(['Future']);
  });
});
