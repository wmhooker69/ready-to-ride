import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { apiFetch, getToken, SessionExpiredError } from '../api.js';
import { bikeTitle, formatMiles, typeLabel } from '../bikes.js';
import AppNav from '../components/AppNav.jsx';

// GET /api/bikes: the logged-in rider's garage.
export default function Bikes() {
  if (!getToken()) return <Navigate to="/login" replace />;
  return <BikeList />;
}

function BikeList() {
  const location = useLocation();
  // One of: loading | error (message) | success (bikes)
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  // A short note after adding, saving or deleting, e.g. "Saved Red Rocket."
  const [notice, setNotice] = useState(location.state?.notice ?? null);

  useEffect(() => {
    const controller = new AbortController();
    apiFetch('/api/bikes', { signal: controller.signal })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(body?.message ?? `Server responded ${res.status}`);
        setState({ status: 'success', bikes: body });
      })
      .catch((err) => {
        if (err.name === 'AbortError' || err instanceof SessionExpiredError) return;
        setState({ status: 'error', message: err.message });
      });
    return () => controller.abort();
  }, [attempt]);

  function retry() {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }

  function removeBike(id, title) {
    setState((s) => ({ ...s, bikes: s.bikes.filter((b) => b._id !== id) }));
    setNotice(`Deleted ${title}.`);
  }

  return (
    <main className="card wide">
      <header className="row">
        <h1>My garage</h1>
        <AppNav />
      </header>

      {notice && <p className="success" role="status">{notice}</p>}

      <p><Link className="button" to="/bikes/new">Add a bike</Link></p>

      {state.status === 'loading' && <p aria-busy="true">Loading bikes…</p>}

      {state.status === 'error' && (
        <div role="alert">
          <p className="error">Couldn&apos;t load your bikes ({state.message}).</p>
          <button type="button" onClick={retry}>Try again</button>
        </div>
      )}

      {state.status === 'success' &&
        (state.bikes.length === 0 ? (
          <p className="muted">No bikes yet. Add your motorcycle, Spyder, Slingshot or trike to get started.</p>
        ) : (
          <ul className="items bikes">
            {state.bikes.map((bike) => (
              <BikeRow key={bike._id} bike={bike} onDeleted={removeBike} />
            ))}
          </ul>
        ))}
    </main>
  );
}

function BikeRow({ bike, onDeleted }) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState(null);
  const title = bikeTitle(bike);

  async function handleDelete() {
    if (!window.confirm(`Delete ${title}? This can't be undone.`)) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/bikes/${bike._id}`, { method: 'DELETE' });
      // 404: it's already gone (deleted in another tab), so drop it here too.
      if (res.ok || res.status === 404) {
        onDeleted(bike._id, title);
        return;
      }
      const body = await res.json().catch(() => null);
      setError(body?.message ?? `Couldn't delete (${res.status}).`);
    } catch (err) {
      if (err instanceof SessionExpiredError) return;
      setError("Couldn't reach the server. Is it running?");
    }
    setDeleting(false);
  }

  return (
    <li className="item bike">
      <div className="item-body">
        <h2>{title}</h2>
        <p className="muted">
          {bike.nickname && <>{`${bike.year} ${bike.make} ${bike.model}`} · </>}
          {typeLabel(bike.type)} · {formatMiles(bike.odometer)}
        </p>
        {bike.vin && <p className="muted mono">VIN {bike.vin}</p>}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <div className="bike-actions">
        <Link to={`/bikes/${bike._id}/edit`} aria-label={`Edit ${title}`}>Edit</Link>
        <button type="button" className="quiet danger" onClick={handleDelete} disabled={deleting}
                aria-label={`Delete ${title}`}>
          {deleting ? 'Deleting…' : 'Delete'}
        </button>
      </div>
    </li>
  );
}
