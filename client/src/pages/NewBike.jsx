import { Navigate, useNavigate } from 'react-router-dom';
import { apiFetch, getToken, SessionExpiredError } from '../api.js';
import { EMPTY_FORM, bikeTitle } from '../bikes.js';
import AppNav from '../components/AppNav.jsx';
import BikeForm from '../components/BikeForm.jsx';

// /bikes/new: POST /api/bikes, then back to the garage.
export default function NewBike() {
  const navigate = useNavigate();
  if (!getToken()) return <Navigate to="/login" replace />;

  // Returns null on success, or a message for the form to show.
  async function create(body) {
    try {
      const res = await apiFetch('/api/bikes', { method: 'POST', body: JSON.stringify(body) });
      const saved = await res.json().catch(() => null);
      if (res.status === 201) {
        navigate('/bikes', { state: { notice: `Added ${bikeTitle(saved)}.` } });
        return null;
      }
      return saved?.message ?? `Couldn't add the bike (${res.status}).`;
    } catch (err) {
      if (err instanceof SessionExpiredError) return null; // already going to /login
      return "Couldn't reach the server. Is it running?";
    }
  }

  return (
    <main className="card wide">
      <header className="row">
        <h1>Add a bike</h1>
        <AppNav />
      </header>
      <BikeForm
        initialValues={EMPTY_FORM}
        submitLabel="Add bike"
        savingLabel="Adding…"
        onSubmit={create}
        onCancel={() => navigate('/bikes')}
      />
    </main>
  );
}
