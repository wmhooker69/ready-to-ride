import { useEffect, useRef, useState } from 'react';
import { api, isSessionExpired } from '../api.js';
import { formatMiles } from '../bikes.js';
import { blankTask, describeTaskDue, taskFormValues, toTaskBody, validateTask } from '../schedule.js';
import { todayLocal } from '../serviceRecords.js';
import { formatDate } from '../vehicles.js';
import Field from './Field.jsx';
import StatusBadge from './StatusBadge.jsx';

/**
 * A bike's maintenance schedule: recurring jobs such as "Oil change every
 * 9,300 miles or 12 months", each with when it's next due and a status.
 * GET / POST / PUT / DELETE /api/bikes/:id/tasks.
 *
 * The server works out "due" from the bike's odometer, so the list reloads
 * when the odometer changes, and when refreshKey changes (the page bumps it
 * when a logged service marked tasks done).
 */
export default function TaskSchedule({ bike, refreshKey = 0 }) {
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(null); // null | 'new' | task id
  const [notice, setNotice] = useState(null);
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    api(`/api/bikes/${bike._id}/tasks`, { signal: controller.signal })
      .then((tasks) => setState({ status: 'success', tasks }))
      .catch((err) => {
        if (err.name === 'AbortError' || isSessionExpired(err)) return;
        setState({ status: 'error', message: err.message });
      });
    return () => controller.abort();
  }, [bike._id, bike.odometer, refreshKey, attempt]);

  function reload() {
    setState((s) => (s.status === 'success' ? s : { status: 'loading' }));
    setAttempt((n) => n + 1);
  }

  // "Use the recommended schedule": the maker's intervals become real tasks,
  // counted from today and the bike's odometer. Jobs already on the list are
  // skipped, so pressing it twice is harmless.
  async function applySchedule() {
    setApplying(true);
    setApplyError(null);
    setNotice(null);
    try {
      const { added, skipped } = await api(`/api/bikes/${bike._id}/tasks/apply-schedule`, { method: 'POST' });
      const addedText = added.length === 1 ? '1 recommended task' : `${added.length} recommended tasks`;
      setNotice(
        added.length === 0
          ? 'Your schedule already has every recommended task.'
          : `Added ${addedText}, counted from today at ${formatMiles(bike.odometer)}.` +
            (skipped.length ? ` Already on your list: ${skipped.join(', ')}.` : '') +
            " Check them against your owner's manual and edit any that differ.",
      );
      reload();
    } catch (err) {
      if (!isSessionExpired(err)) setApplyError(err.message);
    } finally {
      setApplying(false);
    }
  }

  const applyButton = (className) => (
    <button type="button" className={className} onClick={applySchedule} disabled={applying} aria-busy={applying}>
      {applying ? 'Adding the recommended schedule…' : 'Use the recommended schedule'}
    </button>
  );

  function saved(task, verb) {
    setEditing(null);
    setNotice(`${verb} ${task.title}.`);
    reload(); // the server re-sorts by what's most pressing
  }

  return (
    <section className="task-schedule" aria-label="Maintenance schedule">
      <div className="section-head">
        <h2>Maintenance schedule</h2>
        {editing !== 'new' && state.status === 'success' && (
          <div className="card-actions">
            {state.tasks.length > 0 && applyButton('quiet small')}
            <button type="button" className="secondary small" onClick={() => { setEditing('new'); setNotice(null); }}>
              Add a task
            </button>
          </div>
        )}
      </div>
      <p className="muted">Recurring jobs, e.g. an oil change every 9,300 miles or 12 months. We&apos;ll show when each is due.</p>

      {notice && <p className="success" role="status">{notice}</p>}
      {applyError && <p className="error" role="alert">{applyError}</p>}

      {editing === 'new' && (
        <TaskForm bike={bike} onCancel={() => setEditing(null)} onSaved={(t) => saved(t, 'Added')} />
      )}

      {state.status === 'loading' && <p aria-busy="true">Loading the schedule…</p>}
      {state.status === 'error' && (
        <div role="alert">
          <p className="error">Couldn&apos;t load the schedule. {state.message}</p>
          <button type="button" onClick={() => { setState({ status: 'loading' }); setAttempt((n) => n + 1); }}>Try again</button>
        </div>
      )}

      {state.status === 'success' && state.tasks.length === 0 && editing !== 'new' && (
        <div className="empty-state">
          <p className="muted">
            No tasks yet. Start from the maker&apos;s recommended intervals for the {bike.make} {bike.model},
            or add your own.
          </p>
          <div className="card-actions">
            {applyButton('')}
            <button type="button" className="secondary" onClick={() => setEditing('new')}>Add your own task</button>
          </div>
        </div>
      )}

      {state.status === 'success' && state.tasks.length > 0 && (
        <ul className="task-list">
          {state.tasks.map((task) =>
            editing === task._id ? (
              <li key={task._id} className="task-card editing">
                <TaskForm bike={bike} task={task} onCancel={() => setEditing(null)} onSaved={(t) => saved(t, 'Saved')} />
              </li>
            ) : (
              <TaskCard key={task._id} bike={bike} task={task}
                        onEdit={() => { setEditing(task._id); setNotice(null); }}
                        onChanged={(t, verb) => {
                          // A deleted task leaves the list at once; the reload re-sorts the rest.
                          if (verb === 'Deleted') setState((st) => ({ ...st, tasks: st.tasks.filter((x) => x._id !== t._id) }));
                          setNotice(`${verb} ${t.title}.`);
                          reload();
                        }} />
            ),
          )}
        </ul>
      )}
    </section>
  );
}

function TaskCard({ bike, task, onEdit, onChanged }) {
  const [busy, setBusy] = useState(null); // 'done' | 'delete'
  const [error, setError] = useState(null);

  async function act(kind, request) {
    setBusy(kind);
    setError(null);
    try {
      return await request();
    } catch (err) {
      if (!isSessionExpired(err)) setError(err.message);
      return null;
    } finally {
      setBusy(null);
    }
  }

  // "Done today": restarts the countdown from today and the bike's odometer.
  async function doneToday() {
    const updated = await act('done', () =>
      api(`/api/bikes/${bike._id}/tasks/${task._id}`, {
        method: 'PUT',
        body: { lastDoneDate: todayLocal(), lastDoneOdometer: bike.odometer ?? 0 },
      }),
    );
    if (updated) onChanged(updated, 'Marked done:');
  }

  async function remove() {
    if (!window.confirm(`Delete "${task.title}" from the schedule?`)) return;
    const ok = await act('delete', async () => {
      try {
        return await api(`/api/bikes/${bike._id}/tasks/${task._id}`, { method: 'DELETE' });
      } catch (err) {
        if (err.status === 404) return true; // already gone
        throw err;
      }
    });
    if (ok) onChanged(task, 'Deleted');
  }

  return (
    <li className={`task-card status-${task.due.status}`}>
      <div className="service-head">
        <h3>{task.title}</h3>
        <StatusBadge status={task.due.status} kind="task" />
      </div>
      <p className="due-line">{describeTaskDue(task.due)}</p>
      <p className="muted">
        Every {formatMiles(task.intervalMiles)} or {task.intervalMonths === 1 ? 'month' : `${task.intervalMonths} months`} ·
        last done {formatDate(task.lastDoneDate)} at {formatMiles(task.lastDoneOdometer)}
      </p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="card-actions">
        <button type="button" className="secondary small" onClick={doneToday} disabled={busy !== null}
                aria-label={`Mark ${task.title} done today`}>
          {busy === 'done' ? 'Saving…' : 'Done today'}
        </button>
        <button type="button" className="quiet small" onClick={onEdit} disabled={busy !== null} aria-label={`Edit ${task.title}`}>
          Edit
        </button>
        <button type="button" className="quiet danger small" onClick={remove} disabled={busy !== null}
                aria-label={`Delete ${task.title}`}>
          {busy === 'delete' ? 'Deleting…' : 'Delete'}
        </button>
      </div>
    </li>
  );
}

function TaskForm({ bike, task, onSaved, onCancel }) {
  const [values, setValues] = useState(() => (task ? taskFormValues(task) : blankTask(bike)));
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const inFlight = useRef(false);
  const listId = `task-titles-${bike._id}`;

  // Suggest titles from the services that suit this bike.
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ make: bike.make, model: bike.model });
    api(`/api/vehicles/services?${query}`, { auth: false, signal: controller.signal })
      .then((data) => setSuggestions(Array.isArray(data?.services) ? data.services : []))
      .catch(() => {}); // only suggestions: typing still works
    return () => controller.abort();
  }, [bike.make, bike.model]);

  function update(event) {
    const { name, value } = event.target;
    setValues((v) => ({ ...v, [name]: value }));
    setErrors((e) => ({ ...e, [name]: undefined }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (inFlight.current) return;
    const problems = validateTask(values);
    setErrors(problems);
    setError(null);
    if (Object.keys(problems).length > 0) return;

    inFlight.current = true;
    setSaving(true);
    try {
      const path = task ? `/api/bikes/${bike._id}/tasks/${task._id}` : `/api/bikes/${bike._id}/tasks`;
      onSaved(await api(path, { method: task ? 'PUT' : 'POST', body: toTaskBody(values) }));
    } catch (err) {
      if (!isSessionExpired(err)) setError(err.message);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <form className="task-form" onSubmit={handleSubmit} noValidate aria-label={task ? `Edit ${task.title}` : 'Add a maintenance task'}>
      <Field label="Job" error={errors.title} hint="Pick a suggestion or type your own">
        <input name="title" list={listId} placeholder="Oil and filter change" maxLength={100} value={values.title} onChange={update} />
        <datalist id={listId}>{suggestions.map((s) => <option key={s} value={s} />)}</datalist>
      </Field>
      <div className="form-row">
        <Field label="Every how many miles" error={errors.intervalMiles}>
          <input name="intervalMiles" inputMode="numeric" placeholder="5,000" value={values.intervalMiles} onChange={update} />
        </Field>
        <Field label="Or every how many months" error={errors.intervalMonths}>
          <input name="intervalMonths" inputMode="numeric" placeholder="12" value={values.intervalMonths} onChange={update} />
        </Field>
      </div>
      <div className="form-row">
        <Field label="Last done on" error={errors.lastDoneDate}>
          <input type="date" name="lastDoneDate" value={values.lastDoneDate} onChange={update} />
        </Field>
        <Field label="At odometer (miles)" error={errors.lastDoneOdometer}>
          <input name="lastDoneOdometer" inputMode="numeric" value={values.lastDoneOdometer} onChange={update} />
        </Field>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row gap actions">
        <button type="button" className="quiet" onClick={onCancel}>Cancel</button>
        <button type="submit" disabled={saving} aria-busy={saving}>
          {saving ? 'Saving…' : task ? 'Save task' : 'Add task'}
        </button>
      </div>
    </form>
  );
}
