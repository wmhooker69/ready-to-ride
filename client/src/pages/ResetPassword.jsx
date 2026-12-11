import { useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/useAuth.js';
import PublicLayout, { Banner } from '../components/PublicLayout.jsx';
import { validateNewPassword } from '../validation.js';
import { RESET_NOTICE } from './ForgotPassword.jsx';

// Opened from the reset email: /reset-password?token=... Choose a new
// password (typed twice) and you're logged in.
export default function ResetPassword() {
  const { resetWithLink } = useAuth();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  if (done) return <Navigate to="/bikes" replace state={{ notice: RESET_NOTICE }} />;

  async function submit(event) {
    event.preventDefault();
    const problems = {};
    const passwordError = validateNewPassword(password);
    if (passwordError) problems.password = passwordError;
    else if (confirm !== password) problems.confirm = 'The two passwords don’t match';
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;
    setBusy(true);
    setError(null);
    try {
      await resetWithLink({ token, password });
      setDone(true);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <PublicLayout>
      <main id="main" className="auth-page">
        <Banner className="auth-banner" />
        <div className="road-line" aria-hidden="true" />
        <section className="card auth-card" aria-labelledby="reset-heading">
          <h1 id="reset-heading">Choose a new password</h1>
          {token.length < 20 ? (
            <p className="error" role="alert">
              This reset link is incomplete. Open it straight from the email, or <Link to="/forgot-password">ask for a new one</Link>.
            </p>
          ) : (
            <form onSubmit={submit} noValidate>
              <label>
                New password
                <input name="password" type="password" autoComplete="new-password" value={password} disabled={busy}
                       onChange={(e) => { setPassword(e.target.value); setErrors((x) => ({ ...x, password: undefined })); }} />
                {errors.password
                  ? <span className="error field-error" role="alert">{errors.password}</span>
                  : <span className="muted">At least 8 characters</span>}
              </label>
              <label>
                Type it again
                <input name="confirm" type="password" autoComplete="new-password" value={confirm} disabled={busy}
                       onChange={(e) => { setConfirm(e.target.value); setErrors((x) => ({ ...x, confirm: undefined })); }} />
                {errors.confirm && <span className="error field-error" role="alert">{errors.confirm}</span>}
              </label>
              {error && (
                <p className="error" role="alert">{error} <Link to="/forgot-password">Get a new link</Link></p>
              )}
              <button type="submit" disabled={busy} aria-busy={busy}>{busy ? 'Saving…' : 'Save new password and log in'}</button>
            </form>
          )}
          <p className="muted switch">Remembered it? <Link to="/login">Log in</Link></p>
        </section>
      </main>
    </PublicLayout>
  );
}
