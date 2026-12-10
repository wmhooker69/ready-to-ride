import { useNavigate } from 'react-router-dom';
import { api, isSessionExpired } from '../api.js';
import { EMPTY_FORM, bikeTitle } from '../bikes.js';
import AppNav from '../components/AppNav.jsx';
import BikeForm from '../components/BikeForm.jsx';

// /bikes/new: POST /api/bikes, then back to the garage.
export default function NewBike() {
  const navigate = useNavigate();

  // Returns null on success, or a message for the form to show.
  async function create(body) {
    try {
      const saved = await api('/api/bikes', { method: 'POST', body });
      navigate('/bikes', { state: { notice: `Added ${bikeTitle(saved)}.` } });
      return null;
    } catch (err) {
      if (isSessionExpired(err)) return null; // already going to /login
      return err.message; // e.g. the server's "VIN must be 17 letters..."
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
