import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Bike, { BIKE_TYPES, ODOMETER_MAX, maxYear } from '../../models/Bike.js';

// Throwaway MongoDB: real data is never touched.
let mongo;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: 'first-server-bike-model-test' });
}, 120_000);

afterEach(async () => {
  await Bike.deleteMany({});
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

const owner = new mongoose.Types.ObjectId();

// A bike that passes every rule; each test changes one field.
const validBike = (overrides = {}) => ({
  type: 'spyder',
  make: 'Can-Am',
  model: 'Spyder RT',
  year: 2021,
  owner,
  ...overrides,
});

// Runs the schema's rules and returns the message for one field, or
// undefined if that field passed.
async function errorFor(field, overrides) {
  const error = await new Bike(validBike(overrides)).validate().catch((e) => e);
  return error?.errors?.[field]?.message;
}

describe('Bike model', () => {
  test('saves a valid bike and fills in the defaults', async () => {
    const bike = await Bike.create(validBike());

    expect(bike._id).toBeDefined();
    expect(bike.nickname).toBe('');
    expect(bike.vin).toBe('');
    expect(bike.odometer).toBe(0);
    expect(bike.createdAt).toBeInstanceOf(Date);
    expect(bike.updatedAt).toBeInstanceOf(Date);
  });

  test.each(BIKE_TYPES)('accepts type %s', async (type) => {
    expect(await errorFor('type', { type })).toBeUndefined();
  });

  test('trims text and stores the VIN uppercase', async () => {
    const bike = await Bike.create(validBike({
      make: '  Polaris ',
      model: ' Slingshot R  ',
      nickname: ' Red Rocket ',
      vin: ' 57xaauff8j8131234 ',
    }));

    expect(bike.make).toBe('Polaris');
    expect(bike.model).toBe('Slingshot R');
    expect(bike.nickname).toBe('Red Rocket');
    expect(bike.vin).toBe('57XAAUFF8J8131234');
  });

  test.each(['type', 'make', 'model', 'year', 'owner'])('requires %s', async (field) => {
    const message = await errorFor(field, { [field]: undefined });
    expect(message).toMatch(/required|belong to a user/);
  });

  test('rejects an unknown type', async () => {
    expect(await errorFor('type', { type: 'scooter' })).toBe(
      'Type must be motorcycle, spyder, slingshot, or trike'
    );
  });

  test('rejects make, model and nickname over 50 characters', async () => {
    const long = 'x'.repeat(51);
    expect(await errorFor('make', { make: long })).toBe('Make must be 50 characters or fewer');
    expect(await errorFor('model', { model: long })).toBe('Model must be 50 characters or fewer');
    expect(await errorFor('nickname', { nickname: long })).toBe('Nickname must be 50 characters or fewer');
  });

  test('accepts years from 1900 to next year', async () => {
    expect(await errorFor('year', { year: 1900 })).toBeUndefined();
    expect(await errorFor('year', { year: maxYear() })).toBeUndefined();
  });

  test('rejects a year before 1900, after next year, or with a fraction', async () => {
    expect(await errorFor('year', { year: 1899 })).toBe('Year must be 1900 or later');
    expect(await errorFor('year', { year: maxYear() + 1 })).toBe(`Year must be ${maxYear()} or earlier`);
    expect(await errorFor('year', { year: 2020.5 })).toBe('Year must be a whole number, for example 2021');
  });

  test('rejects a VIN that is the wrong length or uses I, O or Q', async () => {
    const message = 'VIN must be 17 letters and digits, without I, O or Q';
    expect(await errorFor('vin', { vin: '57XAAUFF8J813123' })).toBe(message); // 16 characters
    expect(await errorFor('vin', { vin: '57XAAUFF8J81312345' })).toBe(message); // 18 characters
    expect(await errorFor('vin', { vin: '57XAAUFF8J813123O' })).toBe(message); // letter O
    expect(await errorFor('vin', { vin: '57XAAUFF8J81312-4' })).toBe(message); // dash
  });

  test('accepts an odometer of 0 up to the maximum', async () => {
    expect(await errorFor('odometer', { odometer: 0 })).toBeUndefined();
    expect(await errorFor('odometer', { odometer: ODOMETER_MAX })).toBeUndefined();
  });

  test('rejects a negative, fractional or impossibly high odometer', async () => {
    expect(await errorFor('odometer', { odometer: -1 })).toBe('Odometer cannot be negative');
    expect(await errorFor('odometer', { odometer: ODOMETER_MAX + 1 })).toBe('Odometer must be 1,000,000 miles or less');
    expect(await errorFor('odometer', { odometer: 12.5 })).toBe('Odometer must be a whole number of miles');
  });
});
