import express from 'express';

// Weather routes. Mounted at /api/weather in app.js.
const router = express.Router();

const OWM_URL = 'https://api.openweathermap.org/data/2.5/weather';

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

  let upstream;
  try {
    // Give up after 5 seconds rather than leaving the caller hanging.
    upstream = await fetch(`${OWM_URL}?${params}`, { signal: AbortSignal.timeout(5000) });
  } catch (error) {
    console.error('OpenWeatherMap request failed:', error.message);
    return res.status(502).json({ error: 'The weather service could not be reached. Please try again.' });
  }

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
  res.json({
    city: data.name,
    temperature: data.main.temp, // °C, because of units=metric
    description: data.weather[0]?.description ?? '',
  });
});

export default router;
