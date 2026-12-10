import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { API_URL, apiFetch, saveToken } from '../api.js';
import { validateSignup, PASSWORD_MIN, NAME_MAX } from '../validation.js';

export default function Signup() {
  const navigate = useNavigate();
  const [values, setValues] = useState({ name: '', email: '', password: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false); // blocks double-submit before re-render

  function update(event) {
    const { name, value } = event.target;
    setValues((v) => ({ ...v, [name]: value }));
    // Clear a field's error as soon as it's edited.
    setFieldErrors((errs) => ({ ...errs, [name]: undefined }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (inFlight.current) return;

    const problems = validateSignup(values);
    setFieldErrors(problems);
    setError(null);
    if (Object.keys(problems).length > 0) return;

    inFlight.current = true;
    setSubmitting(true);
    try {
      const res = await apiFetch('/signup', {
        auth: false,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: values.name.trim(),
          email: values.email.trim(),
          password: values.password,
        }),
      });
      const body = await res.json().catch(() => null);

      if (res.status === 201) {
        if (body?.token) {
          // Signup logged us in: go straight to the tasks.
          saveToken(body.token);
          navigate('/tasks', { replace: true });
        } else {
          // Your server returns { id, email, displayName } without a token: log in next.
          navigate('/login', { replace: true, state: { email: body?.email ?? values.email.trim(), justSignedUp: true } });
        }
        return;
      }

      if (res.status === 409) {
        setFieldErrors({ email: 'An account with that email already exists.' });
        return;
      }

      // 400 (server-side validation), 429 (too many attempts), 500...
      setError(body?.error ?? `Sign-up failed (${res.status}). Please try again.`);
    } catch {
      setError("Couldn't reach the server. Is it running on " + API_URL + '?');
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  return (
    <main className="card">
      <h1>Create an account</h1>
      <form onSubmit={handleSubmit} noValidate>
        <Field label="Name" error={fieldErrors.name}>
          <input name="name" autoComplete="name" maxLength={NAME_MAX} value={values.name} onChange={update} />
        </Field>
        <Field label="Email" error={fieldErrors.email}>
          <input name="email" type="email" autoComplete="email" value={values.email} onChange={update} />
        </Field>
        <Field label="Password" error={fieldErrors.password} hint={`At least ${PASSWORD_MIN} characters`}>
          <input name="password" type="password" autoComplete="new-password" value={values.password} onChange={update} />
        </Field>

        {error && <p className="error" role="alert">{error}</p>}

        <button type="submit" disabled={submitting} aria-busy={submitting}>
          {submitting ? 'Creating account…' : 'Sign up'}
        </button>
      </form>
      <p className="muted switch">
        Already have an account? <Link to="/login">Log in</Link>
      </p>
    </main>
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
