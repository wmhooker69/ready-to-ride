import { useEffect, useRef, useState } from 'react';
import { api, isSessionExpired } from '../api.js';
import { formatMiles } from '../bikes.js';
import { blankService, toServiceBody, validateService } from '../serviceRecords.js';
import { formatCost, formatDate } from '../vehicles.js';

/**
 * One bike's own maintenance records: the "Log a service" form above the list
 * of services already logged. GET / POST / DELETE /api/bikes/:id/services.
 *
 * onOdometerChange(miles) is called when a logged service moved the bike's
 * odometer up, so the page can show the new reading. onTasksUpdated() is
 * called when it also marked schedule tasks done, so the schedule reloads.
 */
export default function ServiceLog({ bike, onOdometerChange, onTasksUpdated }) {
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api(`/api/bikes/${bike._id}/services`, { signal: controller.signal })
      .then((records) => setState({ status: 'success', records }))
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

  function added(record) {
    // Newest first, the same order the server uses.
    setState((s) => {
      const records = [record, ...(s.records ?? [])].sort(
        (a, b) => b.date.localeCompare(a.date) || b.odometer - a.odometer,
      );
      return { status: 'success', records };
    });
    if (record.odometerUpdated) onOdometerChange?.(record.odometer);
    if (record.tasksUpdated?.length) onTasksUpdated?.();
  }

  function removed(id) {
    setState((s) => ({ ...s, records: s.records.filter((r) => r._id !== id) }));
  }

  return (
    <>
      <LogServiceForm key={bike._id} bike={bike} onSaved={added} />

      <section className="my-records" aria-label="Your service records">
        <h2>Your service records</h2>
        {state.status === 'loading' && <p aria-busy="true">Loading your records…</p>}
        {state.status === 'error' && (
          <div role="alert">
            <p className="error">Couldn&apos;t load your records. {state.message}</p>
            <button type="button" onClick={retry}>Try again</button>
          </div>
        )}
        {state.status === 'success' &&
          (state.records.length === 0 ? (
            <p className="empty-state">No services logged yet. Tick what was done above and press Save.</p>
          ) : (
            <ol className="service-list">
              {state.records.map((r) => <RecordCard key={r._id} bike={bike} record={r} onDeleted={removed} />)}
            </ol>
          ))}
      </section>
    </>
  );
}

function LogServiceForm({ bike, onSaved }) {
  const [options, setOptions] = useState({ status: 'loading' });
  const [values, setValues] = useState(() => blankService(bike));
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);

  // The services to tick, suited to this bike (chain, belt or shaft, etc.).
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ make: bike.make, model: bike.model });
    api(`/api/vehicles/services?${query}`, { auth: false, signal: controller.signal })
      .then((data) => setOptions({ status: 'ready', services: Array.isArray(data?.services) ? data.services : [] }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        // The form still works: the rider types the service instead.
        setOptions({ status: 'error', services: [] });
      });
    return () => controller.abort();
  }, [bike.make, bike.model]);

  function update(event) {
    const { name, value } = event.target;
    setValues((v) => ({ ...v, [name]: value }));
    setErrors((e) => ({ ...e, [name]: undefined, ...(name === 'other' ? { services: undefined } : {}) }));
    setNotice(null);
  }

  function toggle(service) {
    setValues((v) => ({
      ...v,
      chosen: v.chosen.includes(service) ? v.chosen.filter((s) => s !== service) : [...v.chosen, service],
    }));
    setErrors((e) => ({ ...e, services: undefined }));
    setNotice(null);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (inFlight.current) return;
    const problems = validateService(values);
    setErrors(problems);
    setError(null);
    setNotice(null);
    if (Object.keys(problems).length > 0) return;

    inFlight.current = true;
    setSaving(true);
    try {
      const record = await api(`/api/bikes/${bike._id}/services`, { method: 'POST', body: toServiceBody(values) });
      onSaved(record);
      setValues({ ...blankService(bike), odometer: String(Math.max(record.odometer, bike.odometer ?? 0)) });
      setNotice(
        `Saved: ${record.services.join(', ')}.` +
          (record.odometerUpdated ? ` Odometer updated to ${formatMiles(record.odometer)}.` : '') +
          (record.tasksUpdated?.length
            ? ` Marked done in your schedule: ${record.tasksUpdated.map((t) => t.title).join(', ')}.`
            : ''),
      );
    } catch (err) {
      if (!isSessionExpired(err)) setError(err.message);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <form className="log-service" onSubmit={handleSubmit} noValidate aria-label="Log a service">
      <h2>Log a completed service</h2>

      <fieldset className="service-choices" aria-describedby={errors.services ? 'services-error' : undefined}>
        <legend>What was done?</legend>
        {options.status === 'loading' && <p aria-busy="true" className="muted">Loading services…</p>}
        {options.status === 'error' && (
          <p className="muted">Couldn&apos;t load the list of services. Type what was done below.</p>
        )}
        {options.services?.map((service) => (
          <label key={service} className="check">
            <input type="checkbox" name="service" value={service}
                   checked={values.chosen.includes(service)} onChange={() => toggle(service)} />
            {service}
          </label>
        ))}
        <label>
          Something else
          <input name="other" placeholder="e.g. Fitted heated grips" maxLength={100} value={values.other} onChange={update} />
          {errors.other && <span className="error field-error" role="alert">{errors.other}</span>}
        </label>
        {errors.services && <p id="services-error" className="error field-error" role="alert">{errors.services}</p>}
      </fieldset>

      <div className="form-row">
        <Field label="Date" error={errors.date}>
          <input type="date" name="date" value={values.date} onChange={update} />
        </Field>
        <Field label="Odometer (miles)" error={errors.odometer}>
          <input name="odometer" inputMode="numeric" value={values.odometer} onChange={update} />
        </Field>
      </div>

      <div className="form-row">
        <Field label="Cost" error={errors.cost} hint="Optional">
          <input name="cost" inputMode="decimal" placeholder="249.95" value={values.cost} onChange={update} />
        </Field>
        <Field label="Shop" error={errors.shop} hint="Optional">
          <input name="shop" placeholder="Dealer, independent shop, or Me" maxLength={100} value={values.shop} onChange={update} />
        </Field>
      </div>

      <Field label="Notes" error={errors.notes} hint="Optional">
        <textarea name="notes" rows={2} maxLength={1000} value={values.notes} onChange={update} />
      </Field>

      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="success" role="status">{notice}</p>}

      <div className="row gap actions">
        <button type="submit" disabled={saving} aria-busy={saving}>{saving ? 'Saving…' : 'Save to my records'}</button>
      </div>
    </form>
  );
}

function RecordCard({ bike, record, onDeleted }) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState(null);
  const label = `${record.services.join(', ')} on ${formatDate(record.date)}`;

  async function handleDelete() {
    if (!window.confirm(`Delete "${label}" from your records?`)) return;
    setDeleting(true);
    setError(null);
    try {
      await api(`/api/bikes/${bike._id}/services/${record._id}`, { method: 'DELETE' });
      onDeleted(record._id);
    } catch (err) {
      if (isSessionExpired(err)) return;
      if (err.status === 404) return onDeleted(record._id); // already gone
      setError(err.message);
      setDeleting(false);
    }
  }

  return (
    <li className="service-card mine">
      <div className="service-head">
        <h3>{record.services.join(' · ')}</h3>
        {record.cost != null && <span className="service-cost">{formatCost(record.cost)}</span>}
      </div>
      <p className="muted">
        <time dateTime={record.date}>{formatDate(record.date)}</time> · {formatMiles(record.odometer)}
        {record.shop && <> · {record.shop}</>}
      </p>
      {record.notes && <p className="record-notes">{record.notes}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" className="quiet danger small" onClick={handleDelete} disabled={deleting}
              aria-label={`Delete ${label}`}>
        {deleting ? 'Deleting…' : 'Delete'}
      </button>
    </li>
  );
}

function Field({ label, error, hint, children }) {
  return (
    <label>
      {label}
      {children}
      {error ? <span className="error field-error" role="alert">{error}</span> : hint && <span className="muted">{hint}</span>}
    </label>
  );
}
