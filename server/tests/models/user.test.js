import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import User from '../../models/User.js';

// Throwaway MongoDB: real data is never touched.
let mongo;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: 'first-server-user-model-test' });
  // Build the unique email index before the duplicate test relies on it.
  await User.init();
}, 120_000);

afterEach(async () => {
  await User.deleteMany({});
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

const PASSWORD = 'correct-horse-battery';

// A user that passes every rule; each test changes one field.
const validUser = async (overrides = {}) => ({
  email: 'ada@example.com',
  passwordHash: await User.hashPassword(PASSWORD),
  displayName: 'Ada',
  ...overrides,
});

async function errorFor(field, overrides) {
  const error = await new User(await validUser(overrides)).validate().catch((e) => e);
  return error?.errors?.[field]?.message;
}

describe('User model', () => {
  test('saves a valid user with role "user" by default', async () => {
    const user = await User.create(await validUser());

    expect(user.role).toBe('user');
    expect(user.createdAt).toBeInstanceOf(Date);
  });

  test.each(['email', 'passwordHash', 'displayName'])('requires %s', async (field) => {
    expect(await errorFor(field, { [field]: undefined })).toMatch(/is required/);
  });

  test('stores the email trimmed and lowercase', async () => {
    const user = await User.create(await validUser({ email: '  Ada@Example.COM ' }));
    expect(user.email).toBe('ada@example.com');
  });

  test('rejects an email that is not an email address', async () => {
    expect(await errorFor('email', { email: 'not-an-email' })).toBe(
      'Email must be a valid email address, for example ada@example.com'
    );
  });

  test('email is unique, even with different capitals', async () => {
    await User.create(await validUser());
    const error = await User.create(await validUser({ email: 'ADA@example.com' })).catch((e) => e);

    expect(error.code).toBe(11000); // MongoDB's duplicate-key error
    expect(await User.countDocuments()).toBe(1);
  });

  test('trims displayName and limits it to 100 characters', async () => {
    const user = await User.create(await validUser({ displayName: '  Ada L.  ' }));
    expect(user.displayName).toBe('Ada L.');

    expect(await errorFor('displayName', { displayName: 'x'.repeat(101) })).toBe(
      'Display name must be 100 characters or fewer'
    );
  });

  test('rejects an unknown role', async () => {
    expect(await errorFor('role', { role: 'superuser' })).toBe('Role must be "user" or "admin"');
  });

  test('hashPassword makes a bcrypt hash, and checkPassword checks against it', async () => {
    const user = await User.create(await validUser());

    expect(user.passwordHash).not.toBe(PASSWORD);
    expect(user.passwordHash).toMatch(/^\$2[aby]\$12\$/); // bcrypt, cost factor 12
    expect(await user.checkPassword(PASSWORD)).toBe(true);
    expect(await user.checkPassword('wrong-password')).toBe(false);
  });

  test('turning a user into JSON leaves out passwordHash', async () => {
    const user = await User.create(await validUser());
    const json = JSON.parse(JSON.stringify(user));

    expect(json.passwordHash).toBeUndefined();
    expect(json).toMatchObject({ email: 'ada@example.com', displayName: 'Ada' });
  });
});
