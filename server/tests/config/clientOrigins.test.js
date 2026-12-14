import request from 'supertest';
import { clientBase, clientOrigins, DEFAULT_CLIENT_URL } from '../../config/clientOrigins.js';

// CLIENT_URL as it might be pasted into a hosting dashboard.
test('one address; trailing slashes and spaces removed', () => {
  expect(clientOrigins('https://ready-to-ride-six.vercel.app/')).toEqual(['https://ready-to-ride-six.vercel.app']);
  expect(clientOrigins('  https://a.app//  ')).toEqual(['https://a.app']);
});

test('several, comma-separated; the first is where email links point', () => {
  const value = 'https://a.app, http://localhost:5173/';
  expect(clientOrigins(value)).toEqual(['https://a.app', 'http://localhost:5173']);
  expect(clientBase(value)).toBe('https://a.app');
});

test('never a wildcard: "*" is dropped, and alone it falls back to the dev client', () => {
  expect(clientOrigins('*')).toEqual([DEFAULT_CLIENT_URL]);
  expect(clientOrigins('https://a.app,*')).toEqual(['https://a.app']);
});

test('unset or empty: the Vite dev client', () => {
  expect(clientOrigins(undefined)).toEqual(['http://localhost:5173']);
  expect(clientOrigins('')).toEqual(['http://localhost:5173']);
  expect(clientOrigins(' , ')).toEqual(['http://localhost:5173']);
});

describe('CORS on the real app with two allowed origins', () => {
  let app;
  beforeAll(async () => {
    process.env.CLIENT_URL = 'https://ready-to-ride-six.vercel.app/, http://localhost:5173';
    ({ default: app } = await import('../../app.js'));
  });
  afterAll(() => { delete process.env.CLIENT_URL; });

  test.each(['https://ready-to-ride-six.vercel.app', 'http://localhost:5173'])('%s is allowed', async (origin) => {
    const res = await request(app).get('/health').set('Origin', origin);
    expect(res.headers['access-control-allow-origin']).toBe(origin);
  });

  test('any other website gets no CORS header (the browser blocks it)', async () => {
    for (const origin of ['https://evil.example', 'https://ready-to-ride-six.vercel.app.evil.example', 'null']) {
      const res = await request(app).get('/health').set('Origin', origin);
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    }
  });

  test('a preflight from an allowed origin is answered; from another, it is not allowed', async () => {
    const ok = await request(app).options('/api/bikes').set('Origin', 'https://ready-to-ride-six.vercel.app').set('Access-Control-Request-Method', 'POST');
    expect(ok.status).toBe(204);
    expect(ok.headers['access-control-allow-origin']).toBe('https://ready-to-ride-six.vercel.app');
    const bad = await request(app).options('/api/bikes').set('Origin', 'https://evil.example').set('Access-Control-Request-Method', 'POST');
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });

  test('the API home page links to the first origin, without the slash', async () => {
    expect((await request(app).get('/')).body.website).toBe('https://ready-to-ride-six.vercel.app');
  });
});
