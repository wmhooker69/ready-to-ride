import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, isSessionExpired } from '../api.js';
import { bikeTitle } from '../bikes.js';
import AppNav from '../components/AppNav.jsx';

// /parts: "what does my bike take?" One quick-reference card per bike in the
// garage: oil, tires and pressures, chain or belt, spark plug, battery and
// torque specs, from GET /api/vehicles/specs. Made to be read at the parts
// counter, on a phone.
export default function PartsSpecs() {
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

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

  return (
    <main className="card wide">
      <header className="row">
        <h1>Parts &amp; specs</h1>
        <AppNav />
      </header>

      {state.status === 'loading' && <p aria-busy="true">Loading your bikes…</p>}

      {state.status === 'error' && (
        <div role="alert">
          <p className="error">Couldn&apos;t load your bikes. {state.message}</p>
          <button type="button" onClick={retry}>Try again</button>
        </div>
      )}

      {state.status === 'success' &&
        (state.bikes.length === 0 ? (
          <div className="empty-state">
            <h2>No bikes yet</h2>
            <p className="muted">Add a bike to see what oil, tires, plugs and battery it takes.</p>
            <Link className="button" to="/bikes/new">Add your first bike</Link>
          </div>
        ) : (
          <ul className="spec-cards">
            {state.bikes.map((bike) => <SpecCard key={bike._id} bike={bike} />)}
          </ul>
        ))}
    </main>
  );
}

// One bike's card. Loads its own specs, so one slow card doesn't hold up the rest.
function SpecCard({ bike }) {
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const title = bikeTitle(bike);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ make: bike.make, model: bike.model });
    api(`/api/vehicles/specs?${query}`, { auth: false, signal: controller.signal })
      .then((data) => {
        if (!data?.specs) throw new Error("We got specs we couldn't read. Please try again.");
        setState({ status: 'success', ...data });
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        // 404: not a vehicle we have specs for. That's an answer, not a failure.
        setState({ status: err.status === 404 ? 'none' : 'error', message: err.message });
      });
    return () => controller.abort();
  }, [bike.make, bike.model, attempt]);

  function retry() {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }

  return (
    <li className="spec-card" aria-label={`Specs for ${title}`}>
      <h2>{title}</h2>
      {bike.nickname && <p className="muted">{`${bike.year} ${bike.make} ${bike.model}`}</p>}

      {state.status === 'loading' && <p aria-busy="true">Loading specs…</p>}

      {state.status === 'error' && (
        <div role="alert" className="recall-error">
          <p className="error">Couldn&apos;t load the specs. {state.message}</p>
          <button type="button" onClick={retry}>Try again</button>
        </div>
      )}

      {state.status === 'none' && (
        <p className="spec-missing">
          We don&apos;t have specs for the {bike.make} {bike.model} yet. Your owner&apos;s manual lists them
          {' '}under &quot;Specifications&quot;.
        </p>
      )}

      {state.status === 'success' && <SpecSheet specs={state.specs} note={state.note} />}
    </li>
  );
}

const NOT_LISTED = 'Not listed: check your manual';
const show = (value) => value || <span className="muted">{NOT_LISTED}</span>;

function SpecSheet({ specs, note }) {
  const { oil, fluids, tires, drive, sparkPlug, battery, torque } = specs;
  return (
    <>
      <SpecSection title="Engine oil">
        <Row label="Oil">{show(oil.grade)}</Row>
        <Row label="Capacity">{show(oil.capacity)}</Row>
        <Row label="Filter">{show(oil.filter)}</Row>
        {fluids.map((fluid) => {
          const [label, ...rest] = fluid.split(': ');
          return <Row key={fluid} label={rest.length ? label : 'Other'}>{rest.length ? rest.join(': ') : fluid}</Row>;
        })}
      </SpecSection>

      <SpecSection title="Tires">
        <Row label="Front">{show(tires.front)}</Row>
        <Row label="Rear">{show(tires.rear)}</Row>
        <Row label="Pressures">{show(tires.pressures)}</Row>
      </SpecSection>

      <SpecSection title="Drive, plug and battery">
        <Row label="Drive">{show(drive)}</Row>
        <Row label="Spark plug">{show(sparkPlug)}</Row>
        <Row label="Battery">{show(battery)}</Row>
      </SpecSection>

      {torque.length === 0 ? (
        <section className="spec-section">
          <h3>Torque specs</h3>
          <p className="muted spec-empty">Not listed for this model. Use the torque table in your service manual.</p>
        </section>
      ) : (
        <SpecSection title="Torque specs">
          {torque.map(([part, value]) => <Row key={part} label={part}>{value}</Row>)}
        </SpecSection>
      )}

      <p className="spec-note">{note}</p>
    </>
  );
}

function SpecSection({ title, children }) {
  return (
    <section className="spec-section">
      <h3>{title}</h3>
      <dl>{children}</dl>
    </section>
  );
}

function Row({ label, children }) {
  return (
    <div className="spec-row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
