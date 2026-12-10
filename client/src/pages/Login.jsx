import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { API_URL, apiFetch, saveToken } from '../api.js';

export default function Login() {
  const navigate = useNavigate();
  // Coming from signup: fill in the new email and say the account was made.
  const { state } = useLocation();
  const [email, setEmail] = useState(state?.email ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  // A ref updates immediately, so a fast double-click can't start a second
  // request before React re-renders the disabled button.
  const inFlight = useRef(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setError(null);

    try {
      const res = await apiFetch('/api/auth/login', {
        auth: false, // a 401 here means wrong password, not an expired session
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const body = await res.json().catch(() => null);

      if (res.status === 200 && body?.token) {
        saveToken(body.token);
        navigate('/tasks', { replace: true });
        return;
      }

      if (res.status === 401) {
        // Keep the email so they only have to retype the password.
        setPassword('');
        setError('Invalid email or password');
        return;
      }

      // Anything else: 400 (missing fields), 429 (too many attempts), 500...
      setError(body?.message ?? `Login failed (${res.status}). Please try again.`);
    } catch {
      setError("Couldn't reach the server. Is it running on " + API_URL + '?');
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  return (
    <main className="card">
      <h1>Log in</h1>
      {state?.justSignedUp && !error && (
        <p className="success" role="status">Account created. Log in to continue.</p>
      )}
      <form onSubmit={handleSubmit}>
        <label>
          Email
          <input
            type="email"
            name="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label>
          Password
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        <button type="submit" disabled={submitting} aria-busy={submitting}>
          {submitting ? 'Logging in…' : 'Log in'}
        </button>
      </form>
      <p className="muted switch">
        New here? <Link to="/signup">Create an account</Link>
      </p>
    </main>
  );
}
