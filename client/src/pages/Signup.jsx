import { useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/useAuth.js';
import { NAME_MAX, PASSWORD_MIN, validateSignup } from '../validation.js';

export default function Signup() {
  const { isLoggedIn, signup } = useAuth();
  const navigate = useNavigate();
  const { state } = useLocation();
  const destination = state?.from ?? '/bikes';

  const [values, setValues] = useState({ displayName: '', email: '', password: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false); // blocks a double-submit before re-render

  if (isLoggedIn && !submitting) return <Navigate to={destination} replace />;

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
      // Signup logs the new rider straight in.
      await signup({ displayName: values.displayName.trim(), email: values.email.trim(), password: values.password });
      navigate(destination, { replace: true });
    } catch (err) {
      // 409: put the message next to the email field, where the fix is.
      if (err.status === 409) setFieldErrors({ email: err.message });
      else setError(err.message); // always a friendly sentence from api.js
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  return (
    <main className="card">
      <h1>Create an account</h1>
      <form onSubmit={handleSubmit} noValidate>
        <Field label="Display name" error={fieldErrors.displayName}>
          <input name="displayName" autoComplete="nickname" maxLength={NAME_MAX} value={values.displayName}
                 onChange={update} disabled={submitting} />
        </Field>
        <Field label="Email" error={fieldErrors.email}>
          <input name="email" type="email" autoComplete="email" value={values.email}
                 onChange={update} disabled={submitting} />
        </Field>
        <Field label="Password" error={fieldErrors.password} hint={`At least ${PASSWORD_MIN} characters`}>
          <input name="password" type="password" autoComplete="new-password" value={values.password}
                 onChange={update} disabled={submitting} />
        </Field>

        {error && <p className="error" role="alert">{error}</p>}

        <button type="submit" disabled={submitting} aria-busy={submitting}>
          {submitting ? 'Creating account…' : 'Sign up'}
        </button>
      </form>
      <p className="muted switch">
        Already have an account? <Link to="/login" state={state?.from ? { from: state.from } : undefined}>Log in</Link>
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
