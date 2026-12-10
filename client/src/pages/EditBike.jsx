import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, isSessionExpired } from '../api.js';
import { bikeTitle, toFormValues } from '../bikes.js';
import AppNav from '../components/AppNav.jsx';
import BikeForm from '../components/BikeForm.jsx';

// /bikes/:id/edit: GET /api/bikes/:id to fill the form, PUT to save.
export default function EditBike() {
  const { id } = useParams();
  const navigate = useNavigate();
  // One of: loading | notFound | error (message) | success (bike)
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api(`/api/bikes/${id}`, { signal: controller.signal })
      .then((bike) => setState({ status: 'success', bike }))
      .catch((err) => {
        if (err.name === 'AbortError' || isSessionExpired(err)) return;
        // 404: no such bike, or it's someone else's. 400: the id in the URL
        // isn't a real id. Either way there's nothing here to edit.
        if (err.status === 404 || err.status === 400) return setState({ status: 'notFound' });
        setState({ status: 'error', message: err.message });
      });
    return () => controller.abort();
  }, [id, attempt]);

  // Returns null on success, or a message for the form to show.
  async function save(body) {
    try {
      const saved = await api(`/api/bikes/${id}`, { method: 'PUT', body });
      navigate('/bikes', { state: { notice: `Saved ${bikeTitle(saved)}.` } });
      return null;
    } catch (err) {
      if (isSessionExpired(err)) return null; // already going to /login
      if (err.status === 404) return 'This bike no longer exists. It may have been deleted.';
      return err.message;
    }
  }

  return (
    <main className="card wide">
      <header className="row">
        <h1>{state.status === 'success' ? `Edit ${bikeTitle(state.bike)}` : 'Edit bike'}</h1>
        <AppNav />
      </header>

      {state.status === 'loading' && <p aria-busy="true">Loading bike…</p>}

      {state.status === 'notFound' && (
        <div role="alert">
          <p className="error">Bike not found.</p>
          <p><Link to="/bikes">Back to my garage</Link></p>
        </div>
      )}

      {state.status === 'error' && (
        <div role="alert">
          <p className="error">Couldn&apos;t load this bike. {state.message}</p>
          <button type="button" onClick={() => { setState({ status: 'loading' }); setAttempt((n) => n + 1); }}>
            Try again
          </button>
        </div>
      )}

      {state.status === 'success' && (
        <BikeForm
          initialValues={toFormValues(state.bike)}
          submitLabel="Save changes"
          savingLabel="Saving…"
          onSubmit={save}
          onCancel={() => navigate('/bikes')}
        />
      )}
    </main>
  );
}
