import { useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/useAuth.js';
import PublicLayout, { Banner } from '../components/PublicLayout.jsx';

export default function Login() {
  const { isLoggedIn, login } = useAuth();
  const navigate = useNavigate();
  const { state } = useLocation();
  // Where ProtectedRoute was taking them before it sent them here.
  const destination = state?.from ?? '/bikes';

  const [email, setEmail] = useState(state?.email ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  // A ref updates immediately, so a fast double-click can't start a second
  // request before React re-renders the disabled button.
  const inFlight = useRef(false);

  // Already logged in (e.g. pressed Back): nothing to do here.
  if (isLoggedIn && !submitting) return <Navigate to={destination} replace />;

  async function handleSubmit(event) {
    event.preventDefault();
    if (inFlight.current) return;
    if (email.trim() === '' || password === '') {
      setError('Enter your email and password.');
      return;
    }

    inFlight.current = true;
    setSubmitting(true);
    setError(null);
    try {
      await login(email.trim(), password);
      navigate(destination, { replace: true });
    } catch (err) {
      // api.js always throws a friendly sentence, e.g. "Invalid email or
      // password." or "Couldn't reach the server...".
      setError(err.message);
      // Wrong details: keep the email so they only retype the password.
      if (err.status === 401) setPassword('');
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  return (
    <PublicLayout>
      <main id="main" className="auth-page">
        <Banner className="auth-banner" />
        <div className="road-line" aria-hidden="true" />
        <section className="card auth-card" aria-labelledby="login-heading">
          <h1 id="login-heading">Welcome back</h1>
          <p className="auth-lead">Log in to see your garage, maintenance records and recalls.</p>
          {state?.from && !error && <p className="muted" role="status">{state.reason ?? 'Log in to continue.'}</p>}
          <form onSubmit={handleSubmit} noValidate>
            <label>
              Email
              <input type="email" name="email" autoComplete="email" value={email}
                     onChange={(e) => setEmail(e.target.value)} disabled={submitting} />
            </label>
            <label>
              Password
              <input type="password" name="password" autoComplete="current-password" value={password}
                     onChange={(e) => setPassword(e.target.value)} disabled={submitting} />
            </label>

            <p className="forgot"><Link to="/forgot-password">Forgot password?</Link></p>

          {error && <p className="error" role="alert">{error}</p>}

            <button type="submit" disabled={submitting} aria-busy={submitting}>
              {submitting ? 'Logging in…' : 'Log in'}
            </button>
          </form>
          <p className="muted switch">
            New here? <Link to="/signup" state={state?.from ? { from: state.from, reason: state.reason } : undefined}>Create an account</Link>
          </p>
        </section>
      </main>
    </PublicLayout>
  );
}
