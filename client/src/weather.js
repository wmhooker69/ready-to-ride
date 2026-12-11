// Current weather from Open-Meteo (https://open-meteo.com): free, no API key,
// and called straight from the browser. Positions are rounded to 2 decimal
// places (about 1 km) before they're sent. Data is CC BY 4.0, so the page
// credits Open-Meteo.
export const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
export const GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search';
export const PLACE_KEY = 'weatherPlace';

const round = (n) => Math.round(n * 100) / 100;

// WMO weather codes -> words.
const CODES = {
  0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Freezing fog',
  51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 56: 'Freezing drizzle', 57: 'Freezing drizzle',
  61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain',
  71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains',
  80: 'Rain showers', 81: 'Rain showers', 82: 'Violent rain showers', 85: 'Snow showers', 86: 'Snow showers',
  95: 'Thunderstorm', 96: 'Thunderstorm with hail', 99: 'Thunderstorm with hail',
};
export const describeCode = (code) => CODES[code] ?? 'Unknown';

// A plain riding note for the conditions.
export function ridingNote({ temperature, windSpeed, code }) {
  if (code >= 95) return { level: 'bad', text: 'Thunderstorms: not riding weather.' };
  if ([48, 56, 57, 66, 67, 71, 73, 75, 77, 85, 86].includes(code) || temperature <= 32) {
    return { level: 'bad', text: 'Ice or snow possible: best to park it.' };
  }
  if (code >= 51) return { level: 'warn', text: 'Wet roads: give yourself extra stopping distance.' };
  if (windSpeed >= 25) return { level: 'warn', text: 'Gusty: watch for crosswinds, especially on bridges.' };
  if (temperature < 45) return { level: 'warn', text: 'Cold: layer up, and tires need longer to warm.' };
  if (temperature > 95) return { level: 'warn', text: 'Hot: drink plenty of water and take breaks.' };
  if (code === 45) return { level: 'warn', text: 'Fog: ride slower and be seen.' };
  return { level: 'good', text: 'Good riding weather.' };
}

export async function fetchWeather(lat, lon, { signal } = {}) {
  const params = new URLSearchParams({
    latitude: String(round(lat)),
    longitude: String(round(lon)),
    current: 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m',
    temperature_unit: 'fahrenheit',
    wind_speed_unit: 'mph',
    timezone: 'auto',
  });
  const res = await fetch(`${FORECAST_URL}?${params}`, { signal });
  if (!res.ok) throw new Error('The weather service is not answering right now.');
  const data = await res.json();
  const c = data?.current;
  if (typeof c?.temperature_2m !== 'number') throw new Error('The weather service sent something unexpected.');
  return {
    temperature: Math.round(c.temperature_2m),
    feelsLike: Math.round(c.apparent_temperature),
    windSpeed: Math.round(c.wind_speed_10m),
    code: c.weather_code,
    description: describeCode(c.weather_code),
  };
}

// Places matching a name: [{ name, label, lat, lon, admin1, country }].
export async function searchPlaces(name, { signal } = {}) {
  const params = new URLSearchParams({ name: name.trim(), count: '5', language: 'en', format: 'json' });
  const res = await fetch(`${GEOCODE_URL}?${params}`, { signal });
  if (!res.ok) throw new Error('The place search is not answering right now.');
  const data = await res.json();
  return (data?.results ?? []).map((p) => ({
    name: p.name,
    label: [p.name, p.admin1, p.country_code === 'US' ? null : p.country].filter(Boolean).join(', '),
    lat: p.latitude,
    lon: p.longitude,
    admin1: p.admin1 ?? '',
    country: p.country_code ?? '',
  }));
}

export function loadPlace() {
  try {
    const p = JSON.parse(localStorage.getItem(PLACE_KEY));
    return typeof p?.lat === 'number' && typeof p?.lon === 'number' ? p : null;
  } catch {
    return null;
  }
}
export function savePlace(place) {
  try {
    localStorage.setItem(PLACE_KEY, JSON.stringify({ label: place.label, lat: round(place.lat), lon: round(place.lon) }));
  } catch {
    // not remembered
  }
}
