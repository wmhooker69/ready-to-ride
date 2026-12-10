import { useRef, useState } from 'react';
import { BIKE_TYPES, TEXT_MAX, maxYear, toRequestBody, validateBike } from '../bikes.js';

/**
 * The add/edit bike form. Checks the fields with the same rules as the
 * server, then calls onSubmit(body) with the JSON body to send.
 *
 * onSubmit must resolve to null when the save worked, or to a message to
 * show (for example the server's { message } on a 400).
 */
export default function BikeForm({ initialValues, submitLabel, savingLabel, onSubmit, onCancel }) {
  const [values, setValues] = useState(initialValues);
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false); // blocks a double-submit before re-render

  function update(event) {
    const { name, value } = event.target;
    setValues((v) => ({ ...v, [name]: value }));
    // Clear a field's error as soon as it's edited.
    setFieldErrors((errs) => ({ ...errs, [name]: undefined }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (inFlight.current) return;

    const problems = validateBike(values);
    setFieldErrors(problems);
    setError(null);
    if (Object.keys(problems).length > 0) return;

    inFlight.current = true;
    setSaving(true);
    try {
      const message = await onSubmit(toRequestBody(values));
      if (message) setError(message);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="bike-form">
      <Field label="Type" error={fieldErrors.type}>
        <select name="type" value={values.type} onChange={update}>
          <option value="" disabled>Choose…</option>
          {BIKE_TYPES.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
      </Field>

      <div className="form-row">
        <Field label="Make" error={fieldErrors.make}>
          <input name="make" placeholder="Can-Am" maxLength={TEXT_MAX} value={values.make} onChange={update} />
        </Field>
        <Field label="Model" error={fieldErrors.model}>
          <input name="model" placeholder="Spyder RT" maxLength={TEXT_MAX} value={values.model} onChange={update} />
        </Field>
      </div>

      <div className="form-row">
        <Field label="Year" error={fieldErrors.year}>
          <input name="year" inputMode="numeric" placeholder={String(maxYear() - 1)} value={values.year} onChange={update} />
        </Field>
        <Field label="Odometer (miles)" error={fieldErrors.odometer} hint="Optional">
          <input name="odometer" inputMode="numeric" placeholder="12,500" value={values.odometer} onChange={update} />
        </Field>
      </div>

      <Field label="Nickname" error={fieldErrors.nickname} hint="Optional, e.g. Red Rocket">
        <input name="nickname" maxLength={TEXT_MAX} value={values.nickname} onChange={update} />
      </Field>

      <Field label="VIN" error={fieldErrors.vin} hint="Optional. 17 characters; leave blank for bikes made before 1981">
        <input name="vin" autoCapitalize="characters" spellCheck={false} maxLength={17} value={values.vin}
               onChange={update} className="mono" />
      </Field>

      {error && <p className="error" role="alert">{error}</p>}

      <div className="row gap actions">
        <button type="button" className="quiet" onClick={onCancel}>Cancel</button>
        <button type="submit" disabled={saving} aria-busy={saving}>
          {saving ? savingLabel : submitLabel}
        </button>
      </div>
    </form>
  );
}

// A label with its input, an optional hint, and that field's error.
function Field({ label, error, hint, children }) {
  return (
    <label>
      {label}
      {children}
      {error ? (
        <span className="error field-error" role="alert">{error}</span>
      ) : (
        hint && <span className="muted">{hint}</span>
      )}
    </label>
  );
}
