import { useEffect, useRef, useState } from 'react';
import { api, isSessionExpired } from '../api.js';
import { normalizeRecalls } from '../recalls.js';

const BIKE_GONE = "We couldn't find this bike any more. It may have been deleted. Refresh the page to see your garage.";

/**
 * "Check recalls" for one bike card. Calls GET /api/recalls/:bikeId and shows
 * the same states as the rest of the app:
 *   loading  "Checking recalls…"
 *   error    a friendly sentence and "Try again"
 *   empty    no recalls found, and how to be sure (check the VIN)
 *   results  one card per recall: component, summary and remedy, with a
 *            warning on any that say not to ride
 */
export default function RecallCheck({ bikeId, bikeTitle }) {
  // One of: idle | loading | error (message) | done (recalls)
  const [state, setState] = useState({ status: 'idle' });
  const controller = useRef(null);

  // Leaving the page cancels a check that's still running.
  useEffect(() => () => controller.current?.abort(), []);

  async function check() {
    controller.current?.abort();
    controller.current = new AbortController();
    setState({ status: 'loading' });
    try {
      const data = await api(`/api/recalls/${bikeId}`, { signal: controller.current.signal });
      setState({ status: 'done', ...normalizeRecalls(data) });
    } catch (err) {
      if (err.name === 'AbortError' || isSessionExpired(err)) return;
      // 404: the bike is gone (deleted in another tab, say). The server's
      // "Bike not found" is true but doesn't say what to do next.
      const message = err.status === 404 ? BIKE_GONE : err.message; // always a sentence (api.js)
      setState({ status: 'error', message });
    }
  }

  const loading = state.status === 'loading';
  const panelId = `recalls-${bikeId}`;

  return (
    <div className="recall-check">
      {state.status !== 'error' && (
        <button type="button" className="secondary" onClick={check} disabled={loading} aria-busy={loading}
                aria-controls={panelId} aria-label={`Check recalls for ${bikeTitle}`}>
          {loading ? 'Checking recalls…' : state.status === 'done' ? 'Check again' : 'Check recalls'}
        </button>
      )}

      {/* Announced to screen readers as it changes. */}
      <div id={panelId} aria-live="polite">
        {loading && <p className="muted">Checking recalls…</p>}

        {state.status === 'error' && (
          <div role="alert" className="recall-error">
            <p className="error">{state.message}</p>
            <button type="button" onClick={check}>Try again</button>
          </div>
        )}

        {state.status === 'done' && state.count === 0 && (
          <div className="recall-empty">
            <p>No recalls found under this model name.</p>
            <p>NHTSA may list it under another name, so this isn&apos;t an all-clear.</p>
          </div>
        )}

        {state.status === 'done' && state.count > 0 && (
          <>
            <p className="recall-count">
              {state.count === 1 ? '1 recall found' : `${state.count} recalls found`}
            </p>
            <ul className="recall-list">
              {state.recalls.map((recall) => (
                <li key={recall.key} className="recall-card">
                  {recall.doNotRide && (
                    <p className="error"><strong>Do not ride until this is repaired.</strong></p>
                  )}
                  <h3>{recall.component}</h3>
                  {recall.campaignNumber && <p className="muted mono">Campaign {recall.campaignNumber}</p>}
                  <h4>Summary</h4>
                  <p>{recall.summary}</p>
                  <h4>Remedy</h4>
                  <p>{recall.remedy}</p>
                </li>
              ))}
            </ul>
            <p>These may cover only some bikes of this model, and yours may already be fixed.</p>
          </>
        )}

        {state.status === 'done' && (
          <p>
            To be sure, <a href="https://www.nhtsa.gov/recalls" target="_blank" rel="noreferrer">check your VIN at nhtsa.gov</a>.
          </p>
        )}
      </div>
    </div>
  );
}
