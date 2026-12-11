import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { typeLabel } from '../bikes.js';
import AppNav from '../components/AppNav.jsx';
import Weather from '../components/Weather.jsx';
import { findMake, findModel, formatCost, formatDate, useVehicles } from '../vehicles.js';

// /maintenance: pick a make, then a model, and its sample service records
// appear. The choice lives in the address (?make=Honda&model=Rebel%20500),
// so the "Service records" link on a bike card opens straight to that bike,
// and Back goes to the previous choice.
export default function Maintenance() {
  const vehicles = useVehicles();
  const [params, setParams] = useSearchParams();
  const make = params.get('make') ?? '';
  const model = params.get('model') ?? '';

  const makes = vehicles.status === 'ready' ? vehicles.makes : null;
  const makeEntry = findMake(makes, make);
  const modelEntry = findModel(makes, make, model);

  function chooseMake(event) {
    setParams(event.target.value ? { make: event.target.value } : {});
  }

  function chooseModel(event) {
    setParams(event.target.value ? { make: makeEntry.make, model: event.target.value } : { make: makeEntry.make });
  }

  return (
    <main className="card wide">
      <header className="row">
        <h1>Maintenance records</h1>
        <AppNav />
      </header>

      {vehicles.status === 'loading' && <p aria-busy="true">Loading vehicles…</p>}

      {vehicles.status === 'error' && (
        <div role="alert">
          <p className="error">Couldn&apos;t load the list of vehicles. {vehicles.message}</p>
          <button type="button" onClick={vehicles.retry}>Try again</button>
        </div>
      )}

      {makes && (
        <div className="form-row vehicle-picker">
          <label>
            Make
            <select name="make" value={makeEntry?.make ?? ''} onChange={chooseMake}>
              <option value="">Choose a make…</option>
              {makes.map((m) => <option key={m.make} value={m.make}>{m.make}</option>)}
            </select>
          </label>
          <label>
            Model
            <select name="model" value={modelEntry?.model ?? ''} onChange={chooseModel} disabled={!makeEntry}>
              <option value="">{makeEntry ? 'Choose a model…' : 'Choose a make first'}</option>
              {makeEntry?.models.map((m) => (
                <option key={m.model} value={m.model}>{m.model}</option>
              ))}
            </select>
          </label>
        </div>
      )}

      {makes && !modelEntry && (
        <p className="muted pick-hint">
          {make && !makeEntry
            ? `We don't have records for ${make} yet. Choose one of the makes above.`
            : make && model && !modelEntry
              ? `We don't have records for the ${make} ${model} yet. Choose a model above.`
              : 'Choose a make and model to see its service records.'}
        </p>
      )}

      {/* key: a new vehicle starts fresh, in the loading state. */}
      {modelEntry && (
        <ServiceHistory key={`${makeEntry.make}|${modelEntry.model}`} make={makeEntry.make} model={modelEntry.model} />
      )}

      <Weather />
    </main>
  );
}

// The records for one vehicle, with loading, error and empty states.
function ServiceHistory({ make, model }) {
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ make, model });
    api(`/api/vehicles/maintenance?${query}`, { auth: false, signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data?.records)) throw new Error("We got service records we couldn't read. Please try again.");
        setState({ status: 'success', ...data });
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setState({ status: 'error', message: err.message });
      });
    return () => controller.abort();
  }, [make, model, attempt]);

  function retry() {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }

  if (state.status === 'loading') return <p aria-busy="true">Loading service records…</p>;

  if (state.status === 'error') {
    return (
      <div role="alert">
        <p className="error">Couldn&apos;t load the service records. {state.message}</p>
        <button type="button" onClick={retry}>Try again</button>
      </div>
    );
  }

  const { vehicle, records } = state;
  if (records.length === 0) return <p className="empty-state">No service records for this model yet.</p>;

  const total = records.reduce((sum, r) => sum + Number(r.cost || 0), 0);

  return (
    <section className="service-history" aria-label={`Service records for the ${vehicle.make} ${vehicle.model}`}>
      <h2>{vehicle.make} {vehicle.model}</h2>
      <p className="muted">
        {typeLabel(vehicle.type)} · {records.length} services · {formatCost(total)} total
      </p>
      <p className="sample-note">
        Sample records: a typical service history for this model, following the maker&apos;s schedule.
        Costs are typical dealer prices. Always check your owner&apos;s manual.
      </p>

      <ol className="service-list">
        {records.map((r) => (
          <li key={r.id} className="service-card">
            <div className="service-head">
              <h3>{r.service}</h3>
              <span className="service-cost">{formatCost(r.cost)}</span>
            </div>
            <p className="muted">
              <time dateTime={r.date}>{formatDate(r.date)}</time> · {r.odometer.toLocaleString('en-US')} mi · {r.shop}
            </p>
            <ul>
              {r.work.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  );
}
