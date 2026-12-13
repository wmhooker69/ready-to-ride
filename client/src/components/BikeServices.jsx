import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, isSessionExpired } from '../api.js';
import { formatMiles } from '../bikes.js';
import { formatDate } from '../vehicles.js';
import { PhotoThumb } from './WorkOrderPhoto.jsx';

// On a garage bike card: the services logged for this bike, newest first.
// These are the rider's lasting records (saved in the database with the
// bike), shown here so the history stays with the vehicle. Shows the latest
// few; "See all" opens the full list on the Maintenance page, and "Print or
// download history" opens the resale-ready history (/bikes/:id/history).
const SHOWN = 3;

export default function BikeServices({ bike, title }) {
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const link = `/maintenance?bike=${bike._id}`;

  useEffect(() => {
    const controller = new AbortController();
    api(`/api/bikes/${bike._id}/services`, { signal: controller.signal })
      .then((records) => setState({ status: 'success', records: Array.isArray(records) ? records : [] }))
      .catch((err) => {
        if (err.name === 'AbortError' || isSessionExpired(err)) return;
        setState({ status: 'error', message: err.message });
      });
    return () => controller.abort();
  }, [bike._id, attempt]);

  function retry() {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }

  return (
    <section className="bike-services" aria-label={`Service history for ${title}`}>
      <h3>Service history</h3>

      {state.status === 'loading' && <p aria-busy="true" className="muted">Loading services…</p>}

      {state.status === 'error' && (
        <div role="alert" className="recall-error">
          <p className="error">Couldn&apos;t load the service history. {state.message}</p>
          <button type="button" onClick={retry}>Try again</button>
        </div>
      )}

      {state.status === 'success' && state.records.length === 0 && (
        <p className="muted">No services logged yet.</p>
      )}

      {state.status === 'success' && state.records.length > 0 && (
        <>
          <ol>
            {state.records.slice(0, SHOWN).map((r) => (
              <li key={r._id} className={r.photo ? 'has-photo' : undefined}>
                {r.photo && <PhotoThumb bike={bike} record={r} size="small" alt={`Work order for ${r.services.join(', ')}`} />}
                <strong>{r.services.join(', ')}</strong>
                <span className="muted">
                  <time dateTime={r.date}>{formatDate(r.date)}</time> · {formatMiles(r.odometer)}
                  {r.shop && <> · {r.shop}</>}
                </span>
              </li>
            ))}
          </ol>
          <p className="muted">
            {state.records.length === 1 ? '1 service logged' : `${state.records.length} services logged`}
            {state.records.length > SHOWN && (
              <> · <Link to={link} aria-label={`See all services for ${title}`}>See all</Link></>
            )}
            {' · '}
            <Link to={`/bikes/${bike._id}/history`} aria-label={`Printable service history for ${title}`}>
              Print or download history
            </Link>
          </p>
        </>
      )}
    </section>
  );
}
