import request from 'supertest';
import app from '../../app.js';
import { clearWeatherCache } from '../../routes/weather.js';

// These tests never call OpenWeatherMap: global fetch is swapped for a fake
// that records the URL it was given and returns a canned response.
const realFetch = globalThis.fetch;
const realKey = process.env.OWM_KEY;
const realNow = Date.now;
let calledWith;

function fakeFetch(status, body) {
  globalThis.fetch = async (url) => {
    calledWith = new URL(url);
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  };
}

beforeEach(() => {
  process.env.OWM_KEY = 'test-owm-key';
  calledWith = undefined;
  clearWeatherCache();
});

afterEach(() => {
  globalThis.fetch = realFetch;
  Date.now = realNow;
  process.env.OWM_KEY = realKey;
});

describe('GET /api/weather', () => {
  test('400 when city is missing or blank, without calling OpenWeatherMap', async () => {
    fakeFetch(200, {});
    for (const path of ['/api/weather', '/api/weather?city=', '/api/weather?city=%20%20']) {
      const res = await request(app).get(path);
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/City is required/);
    }
    expect(calledWith).toBeUndefined();
  });

  test('builds the URL with the city, appid from OWM_KEY and units=metric', async () => {
    fakeFetch(200, { name: 'São Paulo', main: { temp: 24.3 }, weather: [{ description: 'light rain' }] });
    await request(app).get('/api/weather').query({ city: ' São Paulo ' });

    expect(calledWith.origin + calledWith.pathname).toBe('https://api.openweathermap.org/data/2.5/weather');
    expect(calledWith.searchParams.get('q')).toBe('São Paulo');
    expect(calledWith.searchParams.get('appid')).toBe('test-owm-key');
    expect(calledWith.searchParams.get('units')).toBe('metric');
  });

  test('returns only city, temperature and description', async () => {
    fakeFetch(200, {
      name: 'London',
      main: { temp: 11.6, humidity: 80 },
      weather: [{ id: 500, main: 'Rain', description: 'light rain' }],
      coord: { lon: -0.13, lat: 51.51 },
    });
    const res = await request(app).get('/api/weather?city=london');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ city: 'London', temperature: 11.6, description: 'light rain' });
  });

  test('404 when OpenWeatherMap does not know the city', async () => {
    fakeFetch(404, { cod: '404', message: 'city not found' });
    const res = await request(app).get('/api/weather?city=Nowheresville');
    expect(res.status).toBe(404);
  });

  test('502 with a generic message when OpenWeatherMap rejects the key', async () => {
    fakeFetch(401, { cod: 401, message: 'Invalid API key' });
    const res = await request(app).get('/api/weather?city=London');
    expect(res.status).toBe(502);
    expect(JSON.stringify(res.body)).not.toMatch(/key/i);
  });

  test('504 when OpenWeatherMap takes longer than 5 seconds', async () => {
    // A fetch that never answers on its own, only when its signal is aborted,
    // like a real hung connection.
    let signal;
    globalThis.fetch = (url, options) =>
      new Promise((resolve, reject) => {
        signal = options.signal;
        signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      });

    const started = Date.now();
    const res = await request(app).get('/api/weather?city=London');

    expect(res.status).toBe(504);
    expect(res.body.message).toMatch(/took too long/);
    expect(signal.aborted).toBe(true);
    expect(Date.now() - started).toBeGreaterThanOrEqual(4900);
  }, 10_000);

  test('502 when OpenWeatherMap sends a body that is not JSON', async () => {
    globalThis.fetch = async () => new Response('<html>Bad Gateway</html>', { status: 200 });
    const res = await request(app).get('/api/weather?city=London');
    expect(res.status).toBe(502);
  });

  test('502 when OpenWeatherMap sends JSON without the expected fields', async () => {
    fakeFetch(200, { unexpected: true });
    const res = await request(app).get('/api/weather?city=London');
    expect(res.status).toBe(502);
  });

  test('502 when OpenWeatherMap cannot be reached', async () => {
    globalThis.fetch = async () => {
      throw new TypeError('fetch failed');
    };
    const res = await request(app).get('/api/weather?city=London');
    expect(res.status).toBe(502);
  });

  describe('last good result', () => {
    const LONDON = { name: 'London', main: { temp: 11.6 }, weather: [{ description: 'light rain' }] };

    test('a fresh result has only the three fields, no stale marker', async () => {
      fakeFetch(200, LONDON);
      const res = await request(app).get('/api/weather?city=London');
      expect(res.body).toEqual({ city: 'London', temperature: 11.6, description: 'light rain' });
    });

    test('when OpenWeatherMap fails, returns the last good result marked stale', async () => {
      fakeFetch(200, LONDON);
      await request(app).get('/api/weather?city=London');

      fakeFetch(503, { message: 'down' });
      const res = await request(app).get('/api/weather?city=London');

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ city: 'London', temperature: 11.6, description: 'light rain', stale: true });
      expect(new Date(res.body.updatedAt).toString()).not.toBe('Invalid Date');
    });

    test('falls back on a network error too, and ignores case and spaces in the city', async () => {
      fakeFetch(200, LONDON);
      await request(app).get('/api/weather?city=London');

      globalThis.fetch = async () => {
        throw new TypeError('fetch failed');
      };
      const res = await request(app).get('/api/weather').query({ city: '  LONDON ' });

      expect(res.status).toBe(200);
      expect(res.body.stale).toBe(true);
    });

    test('no fallback for a city that was never fetched', async () => {
      fakeFetch(200, LONDON);
      await request(app).get('/api/weather?city=London');

      fakeFetch(503, { message: 'down' });
      const res = await request(app).get('/api/weather?city=Paris');
      expect(res.status).toBe(502);
    });

    test('no fallback when the saved result is more than 6 hours old', async () => {
      fakeFetch(200, LONDON);
      await request(app).get('/api/weather?city=London');

      const sevenHours = 7 * 60 * 60 * 1000;
      Date.now = () => realNow() + sevenHours;
      fakeFetch(503, { message: 'down' });
      const res = await request(app).get('/api/weather?city=London');
      expect(res.status).toBe(502);
    });

    test('a 404 is not covered up by the cache', async () => {
      fakeFetch(200, LONDON);
      await request(app).get('/api/weather?city=London');

      fakeFetch(404, { message: 'city not found' });
      const res = await request(app).get('/api/weather?city=London');
      expect(res.status).toBe(404);
    });
  });
});
