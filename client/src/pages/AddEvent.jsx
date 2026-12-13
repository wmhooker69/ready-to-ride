import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import AppNav from '../components/AppNav.jsx';
import Field from '../components/Field.jsx';
import { api, isSessionExpired } from '../api.js';
import { savedState, US_STATES } from '../data/states.js';
import { EVENT_ENDS_HINT, todayLocal, validateEvent } from '../events.js';

// Post a local event (bike night, group ride, anniversary party) for the
// landing page's Local Events box, and see or delete the ones you posted.
// POST /api/events, GET /api/events/mine, DELETE /api/events/:id.
const KINDS = [
  { value: 'bike-night', label: 'Bike night' },
  { value: 'group-ride', label: 'Group ride' },
  { value: 'anniversary', label: 'Anniversary party' },
  { value: 'other', label: 'Other' },
];
const blank = () => ({ title: '', kind: 'bike-night', date: '', time: '', venue: '', city: '', state: savedState(), link: '' });
export default function AddEvent() {
  const [values, setValues] = useState(blank);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);
  const [mine, setMine] = useState({ status: 'loading', events: [] });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api('/api/events/mine', { signal: controller.signal })
      .then((events) => setMine({ status: 'success', events }))
      .catch((err) => { if (err.name !== 'AbortError' && !isSessionExpired(err)) setMine({ status: 'error', events: [], message: err.message }); });
    return () => controller.abort();
  }, [attempt]);

  function update(event) {
    const { name, value } = event.target;
    setValues((v) => ({ ...v, [name]: value }));
    setErrors((e) => ({ ...e, [name]: undefined }));
  }

  async function submit(event) {
    event.preventDefault();
    const problems = validateEvent(values);
    setErrors(problems);
    setNotice(null);
    if (Object.keys(problems).length > 0) return;
    setSaving(true);
    setError(null);
    try {
      const body = { ...values, title: values.title.trim(), venue: values.venue.trim(), city: values.city.trim(), link: values.link.trim() };
      const saved = await api('/api/events', { method: 'POST', body });
      setMine((m) => ({ ...m, events: [...m.events, saved].sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`)) }));
      setNotice(`Posted ${saved.title}. It's on the home page now.`);
      setValues((v) => ({ ...blank(), state: v.state }));
    } catch (err) {
      if (!isSessionExpired(err)) setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function remove(e) {
    if (!window.confirm(`Delete ${e.title}?`)) return;
    try {
      await api(`/api/events/${e._id}`, { method: 'DELETE' });
      setMine((m) => ({ ...m, events: m.events.filter((x) => x._id !== e._id) }));
      setNotice(`Deleted ${e.title}.`);
    } catch (err) {
      if (isSessionExpired(err)) return;
      if (err.status === 404) setMine((m) => ({ ...m, events: m.events.filter((x) => x._id !== e._id) }));
      else setError(err.message);
    }
  }

  return (
    <main className="card wide">
      <header className="row">
        <h1>Add a local event</h1>
        <AppNav />
      </header>
      <p className="muted">Bike nights, group rides and anniversary parties show in Local Events on the <Link to="/">home page</Link> for every rider. Keep it friendly: posts with profanity, slurs or insults are turned away.</p>

      {notice && <p className="success" role="status">{notice}</p>}
      <form onSubmit={submit} noValidate className="event-form">
        <Field label="Event name" error={errors.title}>
          <input name="title" maxLength={100} value={values.title} onChange={update} disabled={saving} placeholder="Thursday Bike Night" />
        </Field>
        <div className="form-row">
          <Field label="Kind of event" error={errors.kind}>
            <select name="kind" value={values.kind} onChange={update} disabled={saving}>
              {KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
            </select>
          </Field>
          <Field label="Link (optional)" error={errors.link}>
            <input name="link" type="url" inputMode="url" value={values.link} onChange={update} disabled={saving} placeholder="https://" />
          </Field>
        </div>
        <div className="form-row">
          <Field label="Date" error={errors.date}>
            <input name="date" type="date" min={todayLocal()} value={values.date} onChange={update} disabled={saving} />
          </Field>
          <Field label="Start time (optional)" error={errors.time} hint={EVENT_ENDS_HINT}>
            <input name="time" type="time" value={values.time} onChange={update} disabled={saving} />
          </Field>
        </div>
        <Field label="Place" error={errors.venue} hint="The business, park or meeting spot">
          <input name="venue" maxLength={120} value={values.venue} onChange={update} disabled={saving} />
        </Field>
        <div className="form-row">
          <Field label="City" error={errors.city}>
            <input name="city" maxLength={80} value={values.city} onChange={update} disabled={saving} />
          </Field>
          <Field label="State" error={errors.state}>
            <select name="state" value={values.state} onChange={update} disabled={saving}>
              <option value="">Choose…</option>
              {Object.entries(US_STATES).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select>
          </Field>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          <button type="submit" disabled={saving} aria-busy={saving}>{saving ? 'Posting…' : 'Post event'}</button>
        </div>
      </form>

      <section className="my-events" aria-labelledby="mine-heading">
        <h2 id="mine-heading">Your upcoming events</h2>
        {mine.status === 'loading' && <p className="muted" aria-busy="true">Loading…</p>}
        {mine.status === 'error' && (
          <div role="alert">
            <p className="error">Couldn&apos;t load your events. {mine.message}</p>
            <button type="button" className="small"
                    onClick={() => { setMine({ status: 'loading', events: [] }); setAttempt((n) => n + 1); }}>Try again</button>
          </div>
        )}
        {mine.status === 'success' && mine.events.length === 0 && <p className="muted">You haven&apos;t posted any upcoming events.</p>}
        {mine.events.length > 0 && (
          <ul className="doc-list">
            {mine.events.map((e) => (
              <li key={e._id} className="doc-card">
                <h3>{e.title}</h3>
                <p className="muted">{e.date}{e.time && ` · ${e.time}`} · {e.venue}, {e.city}, {e.state}</p>
                <div className="card-actions">
                  <button type="button" className="quiet danger small" onClick={() => remove(e)} aria-label={`Delete ${e.title}`}>Delete</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
