import { useState } from 'react';
import { apiFetch } from '../api.js';

// Small weather lookup. Talks only to our own server's GET /api/weather,
// which calls OpenWeatherMap with the key kept in the server's .env, so the
// key never reaches the browser.
export default function Weather() {
  const [city, setCity] = useState('');
  // One of: idle | loading | error (message) | success (weather)
  const [state, setState] = useState({ status: 'idle' });

  async function handleSubmit(event) {
    event.preventDefault(); // a form, so pressing Enter works as well as clicking
    const query = city.trim();
    if (query === '') {
      setState({ status: 'error', message: 'Enter a city first.' });
      return;
    }

    setState({ status: 'loading' });
    try {
      // URLSearchParams encodes spaces, commas and accents, e.g. "São Paulo".
      // auth: false because the route is public: no token needed.
      const res = await apiFetch(`/api/weather?${new URLSearchParams({ city: query })}`, { auth: false });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        // Our server's messages: 400 no city, 404 unknown city, 502 service down.
        setState({ status: 'error', message: body?.message ?? `Weather lookup failed (${res.status}).` });
        return;
      }
      setState({ status: 'success', weather: body });
    } catch {
      setState({ status: 'error', message: "Couldn't reach the server. Is it running?" });
    }
  }

  const loading = state.status === 'loading';

  return (
    <section className="weather" aria-labelledby="weather-heading">
      <h2 id="weather-heading">Weather</h2>
      <form className="weather-form" onSubmit={handleSubmit}>
        <label className="visually-hidden" htmlFor="weather-city">City</label>
        <input
          id="weather-city"
          placeholder="City, e.g. London"
          value={city}
          onChange={(e) => setCity(e.target.value)}
        />
        <button type="submit" disabled={loading}>
          {loading ? 'Loading…' : 'Get weather'}
        </button>
      </form>

      <div className="weather-result" aria-live="polite">
        {state.status === 'loading' && <p className="muted">Checking the weather…</p>}
        {state.status === 'error' && <p className="error">{state.message}</p>}
        {state.status === 'success' && (
          <>
            <p>
              <strong>{state.weather.city}</strong>: {Math.round(state.weather.temperature)}°C,{' '}
              {state.weather.description}
            </p>
            {/* The server couldn't get fresh weather and sent its last good result. */}
            {state.weather.stale && (
              <p className="muted">
                Couldn&apos;t refresh. Showing the last reading from{' '}
                {new Date(state.weather.updatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.
              </p>
            )}
          </>
        )}
      </div>
    </section>
  );
}
