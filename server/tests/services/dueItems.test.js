import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Bike from '../../models/Bike.js';
import Document from '../../models/Document.js';
import MaintenanceTask from '../../models/MaintenanceTask.js';
import User from '../../models/User.js';
import { addMonths, daysBetween, dueItems } from '../../services/dueItems.js';

// Throwaway MongoDB: never touches real data.
let mongo;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: 'due-items-test' });
}, 120_000);
afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

// Every test measures from 3 pm UTC on Dec 10, 2026.
const NOW = new Date('2026-12-10T15:00:00Z');
const day = (offset) => new Date(Date.UTC(2026, 11, 10 + offset, 12)); // noon, `offset` days from NOW

let ann;
let bike; // odometer 10,000

async function addUser(email) {
  return User.create({ email, passwordHash: 'not-a-real-hash', displayName: 'Rider' });
}

// A task due in `days` days (by date) and `miles` miles (by odometer).
// Built backwards from the due point: last done 12 months before.
function task({ title = 'Oil change', days = 200, miles = 4000, owner = ann._id, on = bike } = {}) {
  const due = day(days);
  return MaintenanceTask.create({
    owner, bike: on._id, title,
    intervalMonths: 12,
    lastDoneDate: new Date(Date.UTC(due.getUTCFullYear() - 1, due.getUTCMonth(), due.getUTCDate())),
    intervalMiles: 5000,
    lastDoneOdometer: on.odometer + miles - 5000,
  });
}
const doc = ({ title = 'Insurance', days, owner = ann._id, on = bike, kind = 'insurance' }) =>
  Document.create({ owner, bike: on?._id ?? null, kind, title, expiresOn: day(days) });

beforeEach(async () => {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
  ann = await addUser('ann@example.com');
  bike = await Bike.create({ owner: ann._id, type: 'trike', make: 'Harley-Davidson', model: 'Tri Glide Ultra', year: 2023, nickname: 'Big Red', odometer: 10000 });
});

const only = async () => (await dueItems(ann._id, { now: NOW })).items;

describe('date helpers', () => {
  test('daysBetween counts calendar days and ignores the time of day', () => {
    expect(daysBetween(NOW, new Date('2026-12-10T00:00:00Z'))).toBe(0);
    expect(daysBetween(NOW, new Date('2026-12-11T00:01:00Z'))).toBe(1);
    expect(daysBetween(NOW, new Date('2026-12-09T23:59:00Z'))).toBe(-1);
  });

  test('addMonths keeps the day, or uses the last day of a shorter month', () => {
    expect(addMonths(new Date('2026-03-15T09:00:00Z'), 12).toISOString().slice(0, 10)).toBe('2027-03-15');
    expect(addMonths(new Date('2027-01-31T00:00:00Z'), 1).toISOString().slice(0, 10)).toBe('2027-02-28');
    expect(addMonths(new Date('2028-01-31T00:00:00Z'), 1).toISOString().slice(0, 10)).toBe('2028-02-29');
    expect(addMonths(new Date('2026-11-30T00:00:00Z'), 3).toISOString().slice(0, 10)).toBe('2027-02-28');
  });
});

describe('maintenance tasks', () => {
  test.each([
    ['not due: 31 days and 501 miles away', 31, 501, null],
    ['due in 30 days: soon', 30, 4000, 'soon'],
    ['due in 8 days: soon', 8, 4000, 'soon'],
    ['due in 7 days: urgent', 7, 4000, 'urgent'],
    ['due today: urgent', 0, 4000, 'urgent'],
    ['a day past its date: expired', -1, 4000, 'expired'],
    ['500 miles to go, date far off: soon', 200, 500, 'soon'],
    ['1 mile to go: soon', 200, 1, 'soon'],
    ['at its mileage: expired', 200, 0, 'expired'],
    ['past its mileage: expired', 200, -120, 'expired'],
    ['past its mileage and 3 days from its date: expired', 3, -5, 'expired'],
  ])('%s', async (_label, days, miles, status) => {
    await task({ days, miles });
    const items = await only();
    if (status === null) return expect(items).toEqual([]);
    expect(items).toHaveLength(1);
    expect(items[0].status).toBe(status);
    expect(items[0].daysLeft).toBe(days);
    expect(items[0].milesLeft).toBe(miles);
  });

  test('a due task has its details, bike and link', async () => {
    const t = await task({ days: 5, miles: 300 });
    const [item] = await only();
    expect(item).toEqual({
      kind: 'task',
      id: String(t._id),
      title: 'Oil change',
      bike: { id: String(bike._id), name: 'Big Red' },
      status: 'urgent',
      dueDate: '2026-12-15',
      daysLeft: 5,
      dueOdometer: 10300,
      milesLeft: 300,
      link: '/maintenance',
    });
  });

  test("uses each bike's own odometer", async () => {
    const low = await Bike.create({ owner: ann._id, type: 'motorcycle', make: 'Honda', model: 'Rebel 500', year: 2022, odometer: 100 });
    // Both due at 10,300 miles: 300 to go on Big Red, 10,200 on the Rebel.
    await MaintenanceTask.create({ owner: ann._id, bike: bike._id, title: 'A', intervalMonths: 24, lastDoneDate: day(0), intervalMiles: 5000, lastDoneOdometer: 5300 });
    await MaintenanceTask.create({ owner: ann._id, bike: low._id, title: 'B', intervalMonths: 24, lastDoneDate: day(0), intervalMiles: 5000, lastDoneOdometer: 5300 });
    expect((await only()).map((i) => i.title)).toEqual(['A']);
  });

  test("a task whose bike was deleted is skipped, since there's no odometer", async () => {
    await task({ days: -10 });
    await Bike.deleteOne({ _id: bike._id });
    expect(await only()).toEqual([]);
  });
});

describe('documents', () => {
  test.each([
    [31, null],
    [30, 'soon'],
    [8, 'soon'],
    [7, 'urgent'],
    [0, 'urgent'],
    [-1, 'expired'],
    [-400, 'expired'],
  ])('expires in %i days: %s', async (days, status) => {
    await doc({ days });
    const items = await only();
    if (status === null) return expect(items).toEqual([]);
    expect(items).toEqual([expect.objectContaining({ kind: 'document', status, daysLeft: days })]);
  });

  test('a due document has its details and a /documents/:id link', async () => {
    const d = await doc({ days: 12, title: 'Registration', kind: 'registration' });
    const [item] = await only();
    expect(item).toEqual({
      kind: 'document',
      id: String(d._id),
      title: 'Registration',
      documentKind: 'registration',
      bike: { id: String(bike._id), name: 'Big Red' },
      status: 'soon',
      dueDate: '2026-12-22',
      daysLeft: 12,
      link: `/documents/${d._id}`,
    });
  });

  test("a document that isn't for a bike (a license) has bike: null", async () => {
    await doc({ days: 3, title: 'Riding license', kind: 'license', on: null });
    expect((await only())[0].bike).toBeNull();
  });
});

describe('one user only, in order', () => {
  test("never includes another rider's tasks or documents", async () => {
    const bob = await addUser('bob@example.com');
    const bobBike = await Bike.create({ owner: bob._id, type: 'motorcycle', make: 'Yamaha', model: 'MT-07', year: 2022, odometer: 8000 });
    await task({ owner: bob._id, on: bobBike, days: -5 });
    await doc({ owner: bob._id, on: bobBike, days: -5 });
    expect(await only()).toEqual([]);
    expect((await dueItems(bob._id, { now: NOW })).items).toHaveLength(2);
  });

  test("ignores a task pointing at someone else's bike", async () => {
    const bob = await addUser('bob@example.com');
    const bobBike = await Bike.create({ owner: bob._id, type: 'motorcycle', make: 'Yamaha', model: 'MT-07', year: 2022, odometer: 8000 });
    await task({ owner: ann._id, on: bobBike, days: -5 });
    expect(await only()).toEqual([]);
  });

  test('expired first, then urgent, then soon; soonest first within each; tasks and documents split too', async () => {
    await doc({ days: 20, title: 'Insurance' });
    await task({ days: 3, title: 'Brake fluid' });
    await doc({ days: -2, title: 'Registration' });
    await task({ days: -30, title: 'Oil change' });
    await task({ days: 200, miles: 100, title: 'Tires' });
    const result = await dueItems(ann._id, { now: NOW });
    expect(result.items.map((i) => [i.title, i.status])).toEqual([
      ['Oil change', 'expired'],
      ['Registration', 'expired'],
      ['Brake fluid', 'urgent'],
      ['Insurance', 'soon'],
      ['Tires', 'soon'],
    ]);
    expect(result.tasks.map((i) => i.title)).toEqual(['Oil change', 'Brake fluid', 'Tires']);
    expect(result.documents.map((i) => i.title)).toEqual(['Registration', 'Insurance']);
  });

  test('the window can be widened, e.g. 45 days for the monthly summary', async () => {
    await doc({ days: 40 });
    expect(await only()).toEqual([]);
    expect((await dueItems(ann._id, { now: NOW, soonDays: 45 })).items).toHaveLength(1);
  });
});

describe('the MaintenanceTask model', () => {
  test('requires both intervals and both "last done" values', async () => {
    const err = await MaintenanceTask.create({ owner: ann._id, bike: bike._id, title: 'Oil' }).catch((e) => e);
    expect(Object.keys(err.errors).sort()).toEqual(['intervalMiles', 'intervalMonths', 'lastDoneDate', 'lastDoneOdometer']);
  });

  test('intervals must be whole numbers of at least 1', async () => {
    const err = await MaintenanceTask.create({
      owner: ann._id, bike: bike._id, title: 'Oil', intervalMiles: 0, intervalMonths: 1.5, lastDoneOdometer: -1, lastDoneDate: NOW,
    }).catch((e) => e);
    expect(err.errors.intervalMiles.message).toBe('Interval in miles must be at least 1');
    expect(err.errors.intervalMonths.message).toBe('Interval in months must be a whole number');
    expect(err.errors.lastDoneOdometer.message).toBe('Odometer when last done cannot be negative');
  });
});
