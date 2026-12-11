import { useEffect, useState } from 'react';
import { fetchWeather, loadPlace, ridingNote, savePlace, searchPlaces } from '../weather.js';
import { stateCode } from '../data/states.js';

// Current weather at the bottom of the landing page, for the rider's
// location (with their permission) or a city they search for. The place is
// remembered on this device. A US place also sets the state the Local
// Events box shows (onStateFound).
export default function WeatherBar({ onStateFound }) {
  const [place, setPlace] = useState(loadPlace); // { label, lat, lon }
  const [weather, setWeather] = useState({ status: 'idle' });
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState(null);
  const [searchError, setSearchError] = useState(null);
  const [locating, setLocating] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // Weather for the chosen place.
  useEffect(() => {
    if (!place) return undefined;
    const controller = new AbortController();
    fetchWeather(place.lat, place.lon, { signal: controller.signal })
      .then((w) => setWeather({ status: 'success', ...w }))
      .catch((err) => { if (err.name !== 'AbortError') setWeather({ status: 'error', message: err.message }); });
    return () => controller.abort();
  }, [place, attempt]);

  // Already allowed location before? Use it without asking again.
  useEffect(() => {
    if (place || !navigator.permissions?.query || !navigator.geolocation) return;
    navigator.permissions.query({ name: 'geolocation' })
      .then((p) => { if (p.state === 'granted') locate(); })
      .catch(() => {});
    // locate only reads stable setters; run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function choose(p) {
    savePlace(p);
    setWeather({ status: 'loading' });
    setPlace({ label: p.label, lat: p.lat, lon: p.lon });
    setMatches(null);
    setQuery('');
    if (p.country === 'US') {
      const code = stateCode(p.admin1);
      if (code) onStateFound?.(code);
    }
  }

  function locate() {
    if (!navigator.geolocation) {
      setSearchError('This browser can’t share your location. Search for your city instead.');
      return;
    }
    setLocating(true);
    setSearchError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        choose({ label: 'Your location', lat: pos.coords.latitude, lon: pos.coords.longitude });
      },
      () => {
        setLocating(false);
        setSearchError('Location is turned off for this site. Search for your city instead.');
      },
      { maximumAge: 30 * 60 * 1000, timeout: 15_000 },
    );
  }

  async function search(event) {
    event.preventDefault();
    if (query.trim().length < 2) return setSearchError('Type a city name, for example Fayetteville.');
    setSearchError(null);
    try {
      const found = await searchPlaces(query);
      if (found.length === 0) setSearchError(`No place called "${query.trim()}" found. Check the spelling.`);
      else if (found.length === 1) choose(found[0]);
      else setMatches(found);
    } catch (err) {
      setSearchError(err.message);
    }
  }

  const note = weather.status === 'success' ? ridingNote(weather) : null;

  return (
    <section className="weather-bar" aria-labelledby="weather-heading">
      <div className="site-container weather-inner">
        <div className="weather-now" aria-live="polite">
          <h2 id="weather-heading">Current weather{place && <span className="weather-place">: {place.label}</span>}</h2>
          {!place && <p className="muted">See today&apos;s riding conditions where you are.</p>}
          {place && weather.status === 'loading' && <p className="muted" aria-busy="true">Loading weather…</p>}
          {weather.status === 'error' && (
            <div role="alert">
              <p className="error">{weather.message}</p>
              <button type="button" className="small" onClick={() => { setWeather({ status: 'loading' }); setAttempt((n) => n + 1); }}>Try again</button>
            </div>
          )}
          {weather.status === 'success' && (
            <>
              <p className="weather-reading">
                <span className="weather-temp">{weather.temperature}°F</span>
                <span>{weather.description}</span>
                <span className="muted">Feels like {weather.feelsLike}°F · Wind {weather.windSpeed} mph</span>
              </p>
              <p className={`ride-note ride-${note.level}`}>{note.text}</p>
            </>
          )}
        </div>

        <div className="weather-controls">
          <button type="button" className="secondary small" onClick={locate} disabled={locating}>
            {locating ? 'Finding you…' : 'Use my location'}
          </button>
          <form className="weather-search" onSubmit={search} role="search">
            <input type="search" name="city" aria-label="City for weather" placeholder="Or search a city"
                   value={query} onChange={(e) => setQuery(e.target.value)} />
            <button type="submit" className="small">Search</button>
          </form>
          {searchError && <p className="error" role="alert">{searchError}</p>}
          {matches && (
            <ul className="place-matches" aria-label="Matching places">
              {matches.map((m) => (
                <li key={`${m.lat},${m.lon}`}>
                  <button type="button" className="quiet small" onClick={() => choose(m)}>{m.label}</button>
                </li>
              ))}
            </ul>
          )}
          <p className="muted weather-credit">
            Weather by <a href="https://open-meteo.com" target="_blank" rel="noopener noreferrer">Open-Meteo.com</a>
          </p>
        </div>
      </div>
    </section>
  );
}
