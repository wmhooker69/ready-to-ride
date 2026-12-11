import { useRef, useState } from 'react';
import { BIKE_TYPES, TEXT_MAX, maxYear, toRequestBody, validateBike } from '../bikes.js';
import { OTHER, findMake, findModel, useVehicles } from '../vehicles.js';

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
  const vehicles = useVehicles();
  // True once the rider picks "Other…", so typing a name that happens to be
  // listed doesn't flip the field back to the drop-down mid-word.
  const [otherMake, setOtherMake] = useState(false);
  const [otherModel, setOtherModel] = useState(false);

  // Make and model: drop-downs from GET /api/vehicles, with "Other…" for
  // anything not listed. If the list can't be loaded they are plain text
  // boxes, so the form still works.
  const makes = vehicles.status === 'ready' ? vehicles.makes : null;
  const makeEntry = otherMake ? null : findMake(makes, values.make);
  const modelEntry = otherModel || !makeEntry ? null : findModel(makes, values.make, values.model);
  const makeChoice = makeEntry ? makeEntry.make : otherMake || values.make !== '' ? OTHER : '';
  const modelChoice = modelEntry ? modelEntry.model : otherModel || values.model !== '' ? OTHER : '';

  function setField(name, value) {
    setValues((v) => ({ ...v, [name]: value }));
    setFieldErrors((errs) => ({ ...errs, [name]: undefined }));
  }

  function chooseMake(event) {
    const choice = event.target.value;
    setOtherMake(choice === OTHER);
    setOtherModel(false);
    setValues((v) => ({ ...v, make: choice === OTHER ? '' : choice, model: '' }));
    setFieldErrors((errs) => ({ ...errs, make: undefined, model: undefined }));
  }

  // A listed model also says what kind of vehicle it is, so Type is filled in.
  function chooseModel(event) {
    const choice = event.target.value;
    setOtherModel(choice === OTHER);
    if (choice === OTHER) return setField('model', '');
    const type = findModel(makes, values.make, choice)?.type;
    setValues((v) => ({ ...v, model: choice, ...(type ? { type } : {}) }));
    setFieldErrors((errs) => ({ ...errs, model: undefined, ...(type ? { type: undefined } : {}) }));
  }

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
        <Field label="Make" error={fieldErrors.make}
               hint={vehicles.status === 'error' ? "Couldn't load the list of makes, so type it in" : undefined}>
          {makes ? (
            <select name="makeChoice" value={makeChoice} onChange={chooseMake}>
              <option value="" disabled>Choose a make…</option>
              {makes.map((m) => <option key={m.make} value={m.make}>{m.make}</option>)}
              <option value={OTHER}>Other make…</option>
            </select>
          ) : vehicles.status === 'loading' ? (
            <select name="makeChoice" disabled value=""><option value="">Loading makes…</option></select>
          ) : null}
          {(!makes && vehicles.status === 'error') || makeChoice === OTHER ? (
            <input name="make" placeholder="Triumph" maxLength={TEXT_MAX} value={values.make} onChange={update}
                   aria-label={makes ? 'Make (type it in)' : undefined} />
          ) : null}
        </Field>
        <Field label="Model" error={fieldErrors.model}>
          {makeEntry ? (
            <select name="modelChoice" value={modelChoice} onChange={chooseModel}>
              <option value="" disabled>Choose a model…</option>
              {makeEntry.models.map((m) => <option key={m.model} value={m.model}>{m.model}</option>)}
              <option value={OTHER}>Other model…</option>
            </select>
          ) : makes && makeChoice === '' ? (
            <select name="modelChoice" disabled value=""><option value="">Choose a make first</option></select>
          ) : vehicles.status === 'loading' ? (
            <select name="modelChoice" disabled value=""><option value="">Loading models…</option></select>
          ) : null}
          {!makeEntry && (makeChoice === OTHER || vehicles.status === 'error') || (makeEntry && modelChoice === OTHER) ? (
            <input name="model" placeholder="Bonneville T120" maxLength={TEXT_MAX} value={values.model} onChange={update}
                   aria-label={makeEntry ? 'Model (type it in)' : undefined} />
          ) : null}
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
