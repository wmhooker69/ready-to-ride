import express from 'express';

// Weather routes. Mounted at /api/weather in app.js.
const router = express.Router();

const OWM_URL = 'https://api.openweathermap.org/data/2.5/weather';
const TIMEOUT_MS = 5000;

// GET /api/weather?city=London
// Asks OpenWeatherMap for the current weather, server-side, so the API key in
// .env (OWM_KEY) never reaches the browser. Returns only what the client needs.
router.get('/', async (req, res, next) => {
  const { city } = req.query;

  // ?city=a&city=b arrives as an array, so check it's a single, non-blank string.
  if (typeof city !== 'string' || city.trim() === '') {
    return res.status(400).json({ error: 'City is required, for example /api/weather?city=London' });
  }

  // Without a key every lookup would fail: a server setup problem, so it goes
  // to the error handler as a 500.
  if (!process.env.OWM_KEY) {
    return next(new Error('OWM_KEY is not set'));
  }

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

    if (upstream.status === 404) {
      return res.status(404).json({ error: `No weather found for "${city.trim()}". Check the spelling.` });
    }
    if (!upstream.ok) {
      // 401 = bad key, 429 = over the free plan's limit, 5xx = their outage.
      // Logged here; the caller gets a generic message, never our key details.
      console.error(`OpenWeatherMap responded ${upstream.status}`);
      return res.status(502).json({ error: 'The weather service is unavailable right now. Please try again later.' });
    }

    const data = await upstream.json();
    const temperature = data?.main?.temp;
    if (typeof data?.name !== 'string' || typeof temperature !== 'number') {
      throw new Error('OpenWeatherMap response is missing name or main.temp');
    }

    return res.json({
      city: data.name,
      temperature, // °C, because of units=metric
      description: data.weather?.[0]?.description ?? '',
    });
  } catch (error) {
    // Timed out: our 5 seconds ran out while waiting on their service.
    if (error.name === 'AbortError') {
      console.error(`OpenWeatherMap did not answer within ${TIMEOUT_MS / 1000} seconds`);
      return res.status(504).json({ error: 'The weather service took too long to answer. Please try again.' });
    }
    // Anything else is still their side: no connection (DNS, network), or a
    // response that wasn't the JSON we expect.
    console.error('OpenWeatherMap request failed:', error.message);
    return res.status(502).json({ error: 'The weather service could not be reached or sent a bad response. Please try again.' });
  } finally {
    // Always stop the timer, so it can't fire after we've answered.
    clearTimeout(timer);
  }
});

export default router;
