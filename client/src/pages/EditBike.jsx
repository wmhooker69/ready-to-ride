import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { apiFetch, getToken, SessionExpiredError } from '../api.js';
import { bikeTitle, toFormValues } from '../bikes.js';
import AppNav from '../components/AppNav.jsx';
import BikeForm from '../components/BikeForm.jsx';

// /bikes/:id/edit: GET /api/bikes/:id to fill the form, PUT to save.
export default function EditBike() {
  if (!getToken()) return <Navigate to="/login" replace />;
  return <EditBikeForm />;
}

function EditBikeForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  // One of: loading | notFound | error (message) | success (bike)
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    apiFetch(`/api/bikes/${id}`, { signal: controller.signal })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        // 404: no such bike, or it's someone else's. 400: the id in the URL
        // isn't a real id. Either way there's nothing here to edit.
        if (res.status === 404 || res.status === 400) return setState({ status: 'notFound' });
        if (!res.ok) throw new Error(body?.message ?? `Server responded ${res.status}`);
        setState({ status: 'success', bike: body });
      })
      .catch((err) => {
        if (err.name === 'AbortError' || err instanceof SessionExpiredError) return;
        setState({ status: 'error', message: err.message });
      });
    return () => controller.abort();
  }, [id, attempt]);

  // Returns null on success, or a message for the form to show.
  async function save(body) {
    try {
      const res = await apiFetch(`/api/bikes/${id}`, { method: 'PUT', body: JSON.stringify(body) });
      const saved = await res.json().catch(() => null);
      if (res.ok) {
        navigate('/bikes', { state: { notice: `Saved ${bikeTitle(saved)}.` } });
        return null;
      }
      if (res.status === 404) return 'This bike no longer exists. It may have been deleted.';
      return saved?.message ?? `Couldn't save (${res.status}).`;
    } catch (err) {
      if (err instanceof SessionExpiredError) return null; // already going to /login
      return "Couldn't reach the server. Is it running?";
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
          <p className="error">Couldn&apos;t load this bike ({state.message}).</p>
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
