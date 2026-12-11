import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, isSessionExpired } from '../api.js';
import { bikeTitle, typeLabel } from '../bikes.js';
import AppNav from '../components/AppNav.jsx';
import ServiceLog from '../components/ServiceLog.jsx';
import TaskSchedule from '../components/TaskSchedule.jsx';
import { findMake, findModel, formatCost, formatDate, useVehicles } from '../vehicles.js';

// /maintenance: the rider's own maintenance records.
//
//   ?bike=<id>   one of your bikes: its maintenance schedule (recurring
//                tasks and when each is due), then tick the services that
//                were done and save them to your records; your records are
//                listed below, with the model's typical schedule (sample)
//                at the bottom.
//   ?make=&model=  no bike chosen: browse a model's sample schedule.
//
// The choice lives in the address, so the "Service records" link on a bike
// card opens straight to that bike, and Back goes to the previous choice.
export default function Maintenance() {
  const [params, setParams] = useSearchParams();
  const bikeId = params.get('bike') ?? '';
  const [garage, setGarage] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [scheduleVersion, setScheduleVersion] = useState(0); // bumped when a service marks tasks done

  useEffect(() => {
    const controller = new AbortController();
    api('/api/bikes', { signal: controller.signal })
      .then((bikes) => setGarage({ status: 'success', bikes }))
      .catch((err) => {
        if (err.name === 'AbortError' || isSessionExpired(err)) return;
        setGarage({ status: 'error', message: err.message });
      });
    return () => controller.abort();
  }, [attempt]);

  function retry() {
    setGarage({ status: 'loading' });
    setAttempt((n) => n + 1);
  }

  const bikes = garage.status === 'success' ? garage.bikes : [];
  const bike = bikes.find((b) => b._id === bikeId) ?? null;

  function chooseBike(event) {
    setParams(event.target.value ? { bike: event.target.value } : {});
  }

  // A logged service at a higher mileage moved the bike's odometer up.
  function odometerChanged(miles) {
    setGarage((g) => ({ ...g, bikes: g.bikes.map((b) => (b._id === bikeId ? { ...b, odometer: miles } : b)) }));
  }

  return (
    <main className="card wide">
      <header className="row">
        <h1>Maintenance records</h1>
        <AppNav />
      </header>

      {garage.status === 'loading' && <p aria-busy="true">Loading your bikes…</p>}

      {garage.status === 'error' && (
        <div role="alert">
          <p className="error">Couldn&apos;t load your bikes. {garage.message}</p>
          <button type="button" onClick={retry}>Try again</button>
        </div>
      )}

      {garage.status === 'success' && bikes.length === 0 && (
        <div className="empty-state">
          <h2>No bikes yet</h2>
          <p className="muted">Add a bike to start keeping its maintenance records.</p>
          <Link className="button" to="/bikes/new">Add your first bike</Link>
        </div>
      )}

      {bikes.length > 0 && (
        <label className="bike-picker">
          Your bike
          <select name="bike" value={bike?._id ?? ''} onChange={chooseBike}>
            <option value="">Choose a bike…</option>
            {bikes.map((b) => <option key={b._id} value={b._id}>{bikeTitle(b)}</option>)}
          </select>
        </label>
      )}

      {garage.status === 'success' && bikeId && !bike && (
        <p className="error" role="alert">We couldn&apos;t find that bike. Choose one of your bikes above.</p>
      )}

      {bike && (
        <>
          <TaskSchedule key={`tasks-${bike._id}`} bike={bike} refreshKey={scheduleVersion} />
          <ServiceLog key={bike._id} bike={bike} onOdometerChange={odometerChanged}
                      onTasksUpdated={() => setScheduleVersion((n) => n + 1)} />
          <SampleSchedule make={bike.make} model={bike.model} />
        </>
      )}

      {garage.status === 'success' && !bike && <BrowseSamples params={params} setParams={setParams} />}
    </main>
  );
}

// Under a chosen bike: the model's typical schedule, folded away, if it's a
// listed model.
function SampleSchedule({ make, model }) {
  const vehicles = useVehicles();
  const makes = vehicles.status === 'ready' ? vehicles.makes : null;
  const makeEntry = findMake(makes, make);
  const modelEntry = findModel(makes, make, model);
  if (!modelEntry) return null;
  return (
    <details className="sample-schedule">
      <summary>Typical service schedule for the {makeEntry.make} {modelEntry.model} (sample)</summary>
      <ServiceHistory make={makeEntry.make} model={modelEntry.model} />
    </details>
  );
}

// No bike chosen: pick a make, then a model, to see its sample schedule.
function BrowseSamples({ params, setParams }) {
  const vehicles = useVehicles();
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
    <section className="browse-samples" aria-label="Sample service schedules">
      <h2>Sample service schedules</h2>
      <p className="muted">Choose a bike above to log services, or look up a model&apos;s typical schedule.</p>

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

      {makes && !modelEntry && make && (
        <p className="muted pick-hint">
          {!makeEntry
            ? `We don't have records for ${make} yet. Choose one of the makes above.`
            : model
              ? `We don't have records for the ${make} ${model} yet. Choose a model above.`
              : 'Now choose a model.'}
        </p>
      )}

      {/* key: a new vehicle starts fresh, in the loading state. */}
      {modelEntry && (
        <ServiceHistory key={`${makeEntry.make}|${modelEntry.model}`} make={makeEntry.make} model={modelEntry.model} />
      )}
    </section>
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
