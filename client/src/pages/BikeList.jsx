import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api, isSessionExpired } from '../api.js';
import { bikeTitle, formatMiles, typeLabel } from '../bikes.js';
import AppNav from '../components/AppNav.jsx';
import RecallCheck from '../components/RecallCheck.jsx';
import BikeServices from '../components/BikeServices.jsx';
import EmailPreferences from '../components/EmailPreferences.jsx';
import PhoneSetting from '../components/PhoneSetting.jsx';
import ChangePassword from '../components/ChangePassword.jsx';
import MakeLogo from '../components/MakeLogo.jsx';

// /bikes: the logged-in rider's garage. GET /api/bikes for the list, and
// DELETE /api/bikes/:id (after a confirm) from each row. ProtectedRoute
// (App.jsx) keeps logged-out visitors away.
//
// Every state is covered: loading, a friendly error with "Try again", an
// empty garage with a button to add the first bike, and the list.
export default function BikeList() {
  const location = useLocation();
  const navigate = useNavigate();
  // One of: loading | error (message) | success (bikes)
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  // A short note after adding, saving or deleting, e.g. "Saved Red Rocket."
  const [notice, setNotice] = useState(location.state?.notice ?? null);

  // The note arrives with the navigation. Show it once, then take it off
  // this history entry, so a refresh (or coming Back) doesn't show it again.
  useEffect(() => {
    if (location.state?.notice) navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, [location, navigate]);

  useEffect(() => {
    const controller = new AbortController();
    api('/api/bikes', { signal: controller.signal })
      .then((bikes) => setState({ status: 'success', bikes }))
      .catch((err) => {
        if (err.name === 'AbortError' || isSessionExpired(err)) return;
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

      {state.status === 'success' && state.bikes.length > 0 && (
        <p><Link className="button" to="/bikes/new">Add a bike</Link></p>
      )}

      {state.status === 'loading' && <p aria-busy="true">Loading bikes…</p>}

      {state.status === 'error' && (
        <div role="alert">
          <p className="error">Couldn&apos;t load your bikes. {state.message}</p>
          <button type="button" onClick={retry}>Try again</button>
        </div>
      )}

      {state.status === 'success' &&
        (state.bikes.length === 0 ? (
          <div className="empty-state">
            <h2>Your garage is empty</h2>
            <p className="muted">Add your motorcycle, Spyder, Slingshot or trike to start tracking it.</p>
            <Link className="button" to="/bikes/new">Add your first bike</Link>
          </div>
        ) : (
          <ul className="items bikes">
            {state.bikes.map((bike) => (
              <BikeRow key={bike._id} bike={bike} onDeleted={removeBike} />
            ))}
          </ul>
        ))}

      {state.status === 'success' && <EmailPreferences />}
      {state.status === 'success' && <ChangePassword />}
      {state.status === 'success' && <PhoneSetting />}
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
      await api(`/api/bikes/${bike._id}`, { method: 'DELETE' });
      onDeleted(bike._id, title);
    } catch (err) {
      if (isSessionExpired(err)) return;
      // 404: it's already gone (deleted in another tab), so drop it here too.
      if (err.status === 404) return onDeleted(bike._id, title);
      setError(err.message);
      setDeleting(false);
    }
  }

  return (
    <li className="item bike">
      <div className="bike-head">
        <div className="item-body">
          <h2>{title}</h2>
          <p className="muted">
            {bike.nickname && <>{`${bike.year} ${bike.make} ${bike.model}`} · </>}
            {typeLabel(bike.type)} · {formatMiles(bike.odometer)}
          </p>
          {bike.vin && <p className="muted mono">VIN {bike.vin}</p>}
          {error && <p className="error" role="alert">{error}</p>}
        </div>
        {/* The logo of the make entered for this bike, if there is one. */}
        <MakeLogo make={bike.make} model={bike.model} />
      </div>
      <div className="bike-actions">
        <Link to={`/bikes/${bike._id}/edit`} aria-label={`Edit ${title}`}>Edit</Link>
        <button type="button" className="quiet danger" onClick={handleDelete} disabled={deleting}
                aria-label={`Delete ${title}`}>
          {deleting ? 'Deleting…' : 'Delete'}
        </button>
        <Link className="service-link" to={`/maintenance?bike=${bike._id}`} aria-label={`Log a service for ${title}`}>
          Log a service
        </Link>
      </div>
      <BikeServices bike={bike} title={title} />
      <RecallCheck bikeId={bike._id} bikeTitle={title} />
    </li>
  );
}
