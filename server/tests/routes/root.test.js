import request from 'supertest';
import app from '../../app.js';

test('GET / says what this is instead of a 404', async () => {
  const res = await request(app).get('/').expect(200);
  expect(res.body).toMatchObject({ name: 'RideReady API', status: 'ok', health: '/health' });
  expect(res.body.website).toMatch(/^https?:\/\//);
  expect(JSON.stringify(res.body)).not.toMatch(/secret|mongodb|key/i);
});
