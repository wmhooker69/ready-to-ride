import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../../app.js';
import Item from '../../models/Item.js';

// Throwaway MongoDB and a throwaway upload folder: real data and the real
// uploads/ folder are never touched.
let mongo;
let uploadDir;
process.env.JWT_SECRET = 'test-only-secret-not-used-anywhere-else';
process.env.PUBLIC_URL = 'http://api.test';

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: 'first-server-items-test' });
}, 120_000);

beforeEach(async () => {
  uploadDir = await mkdtemp(path.join(os.tmpdir(), 'items-upload-'));
  process.env.UPLOAD_DIR = uploadDir;
});

afterEach(async () => {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
  await rm(uploadDir, { recursive: true, force: true });
});

afterAll(async () => {
  delete process.env.UPLOAD_DIR;
  await mongoose.disconnect();
  await mongo?.stop();
});

const PASSWORD = 'correct-horse-battery';

async function signUpAndLogIn(email) {
  await request(app).post('/api/auth/signup').send({ email, password: PASSWORD, displayName: 'Test User' }).expect(201);
  const res = await request(app).post('/api/auth/login').send({ email, password: PASSWORD }).expect(200);
  return { id: res.body.user.id, token: res.body.token };
}

// The first bytes of a real PNG, followed by some filler.
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);

const filesSaved = async () => readdir(uploadDir);

describe('POST /api/items/:id/image', () => {
  let user;
  let item;

  beforeEach(async () => {
    user = await signUpAndLogIn('owner@example.com');
    item = await Item.create({ name: 'Lamp', userId: user.id });
  });

  const upload = (id = item.id) =>
    request(app).post(`/api/items/${id}/image`).set('Authorization', `Bearer ${user.token}`);

  test('200: stores the file, saves its URL on the item, returns the updated item', async () => {
    const res = await upload().attach('image', PNG, { filename: 'photo.png', contentType: 'image/png' });

    expect(res.status).toBe(200);
    expect(res.body._id).toBe(item.id);
    expect(res.body.name).toBe('Lamp');
    expect(res.body.imageUrl).toMatch(new RegExp(`^http://api\\.test/uploads/${item.id}-[0-9a-f-]+\\.png$`));

    // The URL is saved in MongoDB...
    const saved = await Item.findById(item.id);
    expect(saved.imageUrl).toBe(res.body.imageUrl);

    // ...and the file's bytes are on disk under the name in that URL.
    const [stored] = await filesSaved();
    expect(res.body.imageUrl.endsWith(stored)).toBe(true);
    expect(await readFile(path.join(uploadDir, stored))).toEqual(PNG);
  });

  test('400 when no file is sent', async () => {
    const res = await upload().field('note', 'no file here');
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/No file sent/);
  });

  test('400 when the file is under a different field name', async () => {
    const res = await upload().attach('photo', PNG, { filename: 'photo.png', contentType: 'image/png' });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Unexpected file field "photo". Send the file in the field named "image".');
    expect(res.body.message).toMatch(/"image"/);
  });

  test('400 for a type that is not an allowed image', async () => {
    const res = await upload().attach('image', Buffer.from('hello'), { filename: 'notes.txt', contentType: 'text/plain' });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Only image/jpeg, image/png, image/webp, image/gif images are allowed (got text/plain).');
    expect(await filesSaved()).toHaveLength(0);
  });

  test('400 when the file claims to be a PNG but is not', async () => {
    const fake = Buffer.from('<script>alert(1)</script>');
    const res = await upload().attach('image', fake, { filename: 'evil.png', contentType: 'image/png' });
    expect(res.status).toBe(400);
    expect(await filesSaved()).toHaveLength(0);
  });

  test('413 when the image is over 5 MB', async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]);
    const res = await upload().attach('image', big, { filename: 'big.png', contentType: 'image/png' });
    expect(res.status).toBe(413);
    expect(res.body.message).toBe('File is too large. The limit is 5 MB.');
    expect(await filesSaved()).toHaveLength(0);
  });

  test('401 without a login token, before anything is stored', async () => {
    const res = await request(app)
      .post(`/api/items/${item.id}/image`)
      .attach('image', PNG, { filename: 'photo.png', contentType: 'image/png' });
    expect(res.status).toBe(401);
    expect(await filesSaved()).toHaveLength(0);
  });

  test('403 for someone else’s item, and nothing is stored', async () => {
    const other = await signUpAndLogIn('other@example.com');
    const theirs = await Item.create({ name: 'Chair', userId: other.id });

    const res = await upload(theirs.id).attach('image', PNG, { filename: 'photo.png', contentType: 'image/png' });
    expect(res.status).toBe(403);
    expect(await filesSaved()).toHaveLength(0);
    expect((await Item.findById(theirs.id)).imageUrl).toBe('');
  });

  test('404 for an item that does not exist; 400 for an invalid id', async () => {
    const missing = new mongoose.Types.ObjectId().toString();
    const res404 = await upload(missing).attach('image', PNG, { filename: 'p.png', contentType: 'image/png' });
    expect(res404.status).toBe(404);

    const res400 = await upload('not-an-id').attach('image', PNG, { filename: 'p.png', contentType: 'image/png' });
    expect(res400.status).toBe(400);
  });
});

describe('POST /api/items', () => {
  let user;
  beforeEach(async () => {
    user = await signUpAndLogIn('maker@example.com');
  });
  const create = (body) =>
    request(app).post('/api/items').set('Authorization', `Bearer ${user.token}`).send(body);

  test('201: creates an item owned by the logged-in user, with no image yet', async () => {
    const res = await create({ name: '  Lamp  ' });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: 'Lamp', imageUrl: '', userId: user.id });
    expect(await Item.countDocuments()).toBe(1);
  });

  test('400 for a missing, blank, non-text or too-long name', async () => {
    for (const body of [{}, { name: '   ' }, { name: 42 }, { name: 'x'.repeat(201) }]) {
      const res = await create(body);
      expect(res.status).toBe(400);
    }
    expect(await Item.countDocuments()).toBe(0);
  });

  test('400 when sending userId or imageUrl: owner comes from the token, image from the upload', async () => {
    const other = await signUpAndLogIn('someone@example.com');
    const res1 = await create({ name: 'Lamp', userId: other.id });
    const res2 = await create({ name: 'Lamp', imageUrl: 'http://evil.example/x.png' });

    expect(res1.status).toBe(400);
    expect(res2.status).toBe(400);
    expect(await Item.countDocuments()).toBe(0);
  });

  test('401 without a token', async () => {
    const res = await request(app).post('/api/items').send({ name: 'Lamp' });
    expect(res.status).toBe(401);
  });
});

describe('GET /api/items', () => {
  test('returns only my items, newest first', async () => {
    const me = await signUpAndLogIn('me@example.com');
    const other = await signUpAndLogIn('them@example.com');
    await Item.create({ name: 'Older', userId: me.id, createdAt: new Date('2026-01-01') });
    await Item.create({ name: 'Newer', userId: me.id, createdAt: new Date('2026-02-01') });
    await Item.create({ name: 'Not mine', userId: other.id });

    const res = await request(app).get('/api/items').set('Authorization', `Bearer ${me.token}`);

    expect(res.status).toBe(200);
    expect(res.body.map((item) => item.name)).toEqual(['Newer', 'Older']);
  });

  test('401 without a token', async () => {
    const res = await request(app).get('/api/items');
    expect(res.status).toBe(401);
  });
});
