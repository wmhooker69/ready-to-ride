import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../../app.js';

// Throwaway MongoDB, started only for the "connected" test.
let mongo;

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

// The tests run in order: first with no database, then with one.
describe('GET /health', () => {
  test('503 with database "disconnected" before MongoDB is connected', async () => {
    const res = await request(app).get('/health');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'error', database: 'disconnected', uptime: expect.any(Number) });
  });

  test('200 with database "connected" once MongoDB is connected', async () => {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri(), { dbName: 'first-server-health-test' });

    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', database: 'connected', uptime: expect.any(Number) });
  }, 120_000);

  test('needs no login token', async () => {
    const res = await request(app).get('/health');
    expect(res.status).not.toBe(401);
  });

  test('allows the configured web client through CORS', async () => {
    const res = await request(app).get('/health').set('Origin', 'http://localhost:5173');
    expect(res.headers['access-control-allow-origin']).toBe(process.env.CLIENT_URL || 'http://localhost:5173');
  });
});
