import { afterEach, describe, expect, test, vi } from 'vitest';
import { describeCode, fetchWeather, ridingNote, searchPlaces } from './weather.js';

afterEach(() => vi.unstubAllGlobals());

describe('weather', () => {
  test('codes to words', () => {
    expect(describeCode(0)).toBe('Clear');
    expect(describeCode(63)).toBe('Rain');
    expect(describeCode(1234)).toBe('Unknown');
  });

  test.each([
    [{ temperature: 72, windSpeed: 5, code: 1 }, 'good'],
    [{ temperature: 72, windSpeed: 5, code: 95 }, 'bad'],
    [{ temperature: 30, windSpeed: 5, code: 0 }, 'bad'],
    [{ temperature: 60, windSpeed: 5, code: 61 }, 'warn'],
    [{ temperature: 60, windSpeed: 30, code: 0 }, 'warn'],
    [{ temperature: 40, windSpeed: 5, code: 0 }, 'warn'],
    [{ temperature: 100, windSpeed: 5, code: 0 }, 'warn'],
  ])('riding note %o → %s', (w, level) => expect(ridingNote(w).level).toBe(level));

  test('fetchWeather rounds the position and reads °F and mph', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ current: { temperature_2m: 71.6, apparent_temperature: 70.2, weather_code: 2, wind_speed_10m: 8.4 } })));
    vi.stubGlobal('fetch', fetch);
    expect(await fetchWeather(35.05271, -78.87836)).toEqual({ temperature: 72, feelsLike: 70, windSpeed: 8, code: 2, description: 'Partly cloudy' });
    const url = new URL(fetch.mock.calls[0][0]);
    expect(url.searchParams.get('latitude')).toBe('35.05');
    expect(url.searchParams.get('longitude')).toBe('-78.88');
    expect(url.searchParams.get('temperature_unit')).toBe('fahrenheit');
  });

  test('fetchWeather: a failure becomes a plain sentence', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })));
    await expect(fetchWeather(1, 2)).rejects.toThrow('The weather service is not answering right now.');
  });

  test('searchPlaces labels US places with the state, others with the country', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ results: [
      { name: 'Fayetteville', admin1: 'North Carolina', country_code: 'US', country: 'United States', latitude: 35.05, longitude: -78.88 },
      { name: 'Paris', admin1: 'Île-de-France', country_code: 'FR', country: 'France', latitude: 48.85, longitude: 2.35 },
    ] }))));
    expect((await searchPlaces('x')).map((p) => p.label)).toEqual(['Fayetteville, North Carolina', 'Paris, Île-de-France, France']);
  });
});
