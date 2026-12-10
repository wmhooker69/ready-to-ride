import express from 'express';

// Weather routes. Mounted at /api/weather in app.js.
const router = express.Router();

const OWM_URL = 'https://api.openweathermap.org/data/2.5/weather';
const TIMEOUT_MS = 5000;

// Last good result per city, used when OpenWeatherMap fails. Kept in memory,
// so it empties when the server restarts.
const CACHE_MAX_CITIES = 100; // oldest entry is dropped past this
const CACHE_MAX_AGE_MS = 6 * 60 * 60 * 1000; // older than 6 hours is too stale to show
const lastGood = new Map(); // "london" -> { weather: {...}, savedAt: Date }

// "  LONDON " and "london" are the same lookup.
const cacheKey = (city) => city.trim().toLowerCase();

function remember(key, weather) {
  lastGood.delete(key); // re-insert so this city counts as newest
  lastGood.set(key, { weather, savedAt: new Date() });
  if (lastGood.size > CACHE_MAX_CITIES) {
    lastGood.delete(lastGood.keys().next().value); // Maps keep insertion order
  }
}

// For tests: start each one with an empty cache.
export function clearWeatherCache() {
  lastGood.clear();
}

// OpenWeatherMap failed. Answer with the last good result for this city if we
// have a recent one, marked stale; otherwise with the error.
function respondWithFallback(res, key, status, message) {
  const cached = lastGood.get(key);
  if (cached && Date.now() - cached.savedAt.getTime() <= CACHE_MAX_AGE_MS) {
    return res.json({ ...cached.weather, stale: true, updatedAt: cached.savedAt.toISOString() });
  }
  return res.status(status).json({ message: message });
}

// GET /api/weather?city=London
// Asks OpenWeatherMap for the current weather, server-side, so the API key in
// .env (OWM_KEY) never reaches the browser. Returns only what the client needs.
router.get('/', async (req, res, next) => {
  const { city } = req.query;

  // ?city=a&city=b arrives as an array, so check it's a single, non-blank string.
  if (typeof city !== 'string' || city.trim() === '') {
    return res.status(400).json({ message: 'City is required, for example /api/weather?city=London' });
  }

  // Without a key every lookup would fail: a server setup problem, so it goes
  // to the error handler as a 500.
  if (!process.env.OWM_KEY) {
    return next(new Error('OWM_KEY is not set'));
  }

  const key = cacheKey(city);

  // URLSearchParams encodes the city safely (spaces, commas, accents, &...).
  const params = new URLSearchParams({
    q: city.trim(),
    appid: process.env.OWM_KEY,
    units: 'metric',
  });

  // Give up after 5 seconds rather than leaving the caller hanging. The timer
  // covers the whole exchange: connecting, the status line, and the body.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const upstream = await fetch(`${OWM_URL}?${params}`, { signal: controller.signal });

    // Not a failure of their service: the city really doesn't exist, so no
    // cached fallback.
    if (upstream.status === 404) {
      return res.status(404).json({ message: `No weather found for "${city.trim()}". Check the spelling.` });
    }
    if (!upstream.ok) {
      // 401 = bad key, 429 = over the free plan's limit, 5xx = their outage.
      // Logged here; the caller gets a generic message, never our key details.
      console.error(`OpenWeatherMap responded ${upstream.status}`);
      return respondWithFallback(res, key, 502, 'The weather service is unavailable right now. Please try again later.');
    }

    const data = await upstream.json();
    const temperature = data?.main?.temp;
    if (typeof data?.name !== 'string' || typeof temperature !== 'number') {
      throw new Error('OpenWeatherMap response is missing name or main.temp');
    }

    const weather = {
      city: data.name,
      temperature, // °C, because of units=metric
      description: data.weather?.[0]?.description ?? '',
    };
    remember(key, weather);
    return res.json(weather);
  } catch (error) {
    // Timed out: our 5 seconds ran out while waiting on their service.
    if (error.name === 'AbortError') {
      console.error(`OpenWeatherMap did not answer within ${TIMEOUT_MS / 1000} seconds`);
      return respondWithFallback(res, key, 504, 'The weather service took too long to answer. Please try again.');
    }
    // Anything else is still their side: no connection (DNS, network), or a
    // response that wasn't the JSON we expect.
    console.error('OpenWeatherMap request failed:', error.message);
    return respondWithFallback(res, key, 502, 'The weather service could not be reached or sent a bad response. Please try again.');
  } finally {
    // Always stop the timer, so it can't fire after we've answered.
    clearTimeout(timer);
  }
});

export default router;
