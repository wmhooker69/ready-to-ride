import { useEffect, useRef, useState } from 'react';
import { api, isSessionExpired } from '../api.js';
import { normalizeRecalls } from '../recalls.js';

const NOT_AVAILABLE = "Recall checks aren't available for this bike right now. Please try again later.";

/**
 * "Check recalls" for one bike card. Calls GET /recalls/:bikeId and shows
 * the same states as the rest of the app:
 *   loading  "Checking recalls…"
 *   error    a friendly sentence and "Try again"
 *   empty    "No recalls found for this model"
 *   results  one card per recall: component, summary and remedy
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
      const data = await api(`/recalls/${bikeId}`, { signal: controller.current.signal });
      setState({ status: 'done', ...normalizeRecalls(data) });
    } catch (err) {
      if (err.name === 'AbortError' || isSessionExpired(err)) return;
      // 404: the server has no recall check for this bike (or no recall
      // route at all). Its own 404 text names the URL, which means nothing
      // to a rider, so say it plainly.
      const message = err.status === 404 ? NOT_AVAILABLE : err.message; // always a sentence (api.js)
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
          <p className="recall-empty">No recalls found for this model</p>
        )}

        {state.status === 'done' && state.count > 0 && (
          <>
            <p className="recall-count">
              {state.count === 1 ? '1 recall found' : `${state.count} recalls found`}
            </p>
            <ul className="recall-list">
              {state.recalls.map((recall) => (
                <li key={recall.key} className="recall-card">
                  <h3>{recall.component}</h3>
                  {recall.campaignNumber && <p className="muted mono">Campaign {recall.campaignNumber}</p>}
                  <h4>Summary</h4>
                  <p>{recall.summary}</p>
                  <h4>Remedy</h4>
                  <p>{recall.remedy}</p>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
