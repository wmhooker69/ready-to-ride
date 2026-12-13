import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../../app.js';
import ServicePhoto from '../../models/ServicePhoto.js';

// Throwaway MongoDB: never touches real data.
let mongo;
process.env.JWT_SECRET = 'test-only-secret-not-used-anywhere-else';
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: 'service-photos-test' });
}, 120_000);
afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

// The smallest files that pass the "really an image" check.
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);

async function rider(email) {
  const res = await request(app).post('/api/auth/signup').send({ email, password: 'correct-horse-battery', displayName: 'Rider' }).expect(201);
  return { Authorization: `Bearer ${res.body.token}` };
}
async function addBike(auth) {
  const res = await request(app).post('/api/bikes').set(auth).send({ type: 'motorcycle', make: 'Honda', model: 'Rebel 500', year: 2021, odometer: 3000 }).expect(201);
  return res.body._id;
}
async function addService(auth, bike) {
  const res = await request(app).post(`/api/bikes/${bike}/services`).set(auth)
    .send({ services: ['Oil and filter change'], date: '2026-12-01', odometer: 3100 }).expect(201);
  return res.body._id;
}

let ann;
let bike;
let record;
const photoUrl = (b = bike, r = record) => `/api/bikes/${b}/services/${r}/photo`;
beforeEach(async () => {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
  ann = await rider('ann@example.com');
  bike = await addBike(ann);
  record = await addService(ann, bike);
});

describe('adding a work order photo', () => {
  test('saves it, lists it on the record, and serves it back to the owner', async () => {
    const put = await request(app).put(photoUrl()).set(ann).attach('image', JPEG, { filename: 'work-order.jpg', contentType: 'image/jpeg' }).expect(200);
    expect(put.body.photo).toMatchObject({ contentType: 'image/jpeg', size: JPEG.length });

    const list = await request(app).get(`/api/bikes/${bike}/services`).set(ann).expect(200);
    expect(list.body[0].photo).toMatchObject({ contentType: 'image/jpeg', size: JPEG.length });

    const get = await request(app).get(photoUrl()).set(ann).buffer(true).parse((res, cb) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    }).expect(200);
    expect(get.headers['content-type']).toBe('image/jpeg');
    expect(get.headers['cache-control']).toBe('private, max-age=300');
    expect(get.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.compare(get.body, JPEG)).toBe(0);
  });

  test('uploading again replaces the photo: still one per record', async () => {
    await request(app).put(photoUrl()).set(ann).attach('image', JPEG, { filename: 'a.jpg', contentType: 'image/jpeg' }).expect(200);
    const again = await request(app).put(photoUrl()).set(ann).attach('image', PNG, { filename: 'b.png', contentType: 'image/png' }).expect(200);
    expect(again.body.photo.contentType).toBe('image/png');
    expect(await ServicePhoto.countDocuments()).toBe(1);
  });

  test('a record without a photo lists photo: null and its photo is 404', async () => {
    const list = await request(app).get(`/api/bikes/${bike}/services`).set(ann).expect(200);
    expect(list.body[0].photo).toBeNull();
    const res = await request(app).get(photoUrl()).set(ann).expect(404);
    expect(res.body.message).toBe('This service has no photo.');
  });
});

describe('refused uploads', () => {
  test('no file', async () => {
    const res = await request(app).put(photoUrl()).set(ann).expect(400);
    expect(res.body.message).toMatch(/Choose a photo/);
  });

  test('a GIF, or a text file named .jpg', async () => {
    const gif = Buffer.from('GIF89a......');
    let res = await request(app).put(photoUrl()).set(ann).attach('image', gif, { filename: 'x.gif', contentType: 'image/gif' }).expect(400);
    expect(res.body.message).toBe('The photo must be a JPEG, PNG or WebP image.');
    res = await request(app).put(photoUrl()).set(ann).attach('image', Buffer.from('not an image'), { filename: 'x.jpg', contentType: 'image/jpeg' }).expect(400);
    expect(res.body.message).toMatch(/isn't a real image/);
    expect(await ServicePhoto.countDocuments()).toBe(0);
  });

  test('not a valid id', async () => {
    await request(app).put('/api/bikes/nope/services/nope/photo').set(ann).attach('image', JPEG, { filename: 'a.jpg', contentType: 'image/jpeg' }).expect(400);
  });
});

describe('only the owner', () => {
  test("someone else can't add, see or remove the photo, and nobody can without logging in", async () => {
    await request(app).put(photoUrl()).set(ann).attach('image', JPEG, { filename: 'a.jpg', contentType: 'image/jpeg' }).expect(200);
    const bob = await rider('bob@example.com');
    await request(app).get(photoUrl()).set(bob).expect(404);
    await request(app).put(photoUrl()).set(bob).attach('image', PNG, { filename: 'b.png', contentType: 'image/png' }).expect(404);
    await request(app).delete(photoUrl()).set(bob).expect(404);
    await request(app).get(photoUrl()).expect(401);
    const still = await ServicePhoto.findOne().lean();
    expect(still.contentType).toBe('image/jpeg');
  });

  test('uploads are not reachable through the public /uploads folder', async () => {
    await request(app).put(photoUrl()).set(ann).attach('image', JPEG, { filename: 'work-order.jpg', contentType: 'image/jpeg' }).expect(200);
    await request(app).get('/uploads/work-order.jpg').expect(404);
  });
});

describe('removing', () => {
  test('DELETE photo removes just the photo', async () => {
    await request(app).put(photoUrl()).set(ann).attach('image', JPEG, { filename: 'a.jpg', contentType: 'image/jpeg' }).expect(200);
    const res = await request(app).delete(photoUrl()).set(ann).expect(200);
    expect(res.body.record.photo).toBeNull();
    await request(app).delete(photoUrl()).set(ann).expect(404);
    expect(await ServicePhoto.countDocuments()).toBe(0);
  });

  test('deleting the service record, the bike or the account takes the photo with it', async () => {
    await request(app).put(photoUrl()).set(ann).attach('image', JPEG, { filename: 'a.jpg', contentType: 'image/jpeg' }).expect(200);
    await request(app).delete(`/api/bikes/${bike}/services/${record}`).set(ann).expect(200);
    expect(await ServicePhoto.countDocuments()).toBe(0);

    const second = await addService(ann, bike);
    await request(app).put(photoUrl(bike, second)).set(ann).attach('image', JPEG, { filename: 'a.jpg', contentType: 'image/jpeg' }).expect(200);
    await request(app).delete(`/api/bikes/${bike}`).set(ann).expect(200);
    expect(await ServicePhoto.countDocuments()).toBe(0);
  });
});
