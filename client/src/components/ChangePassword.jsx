import { useState } from 'react';
import { isSessionExpired } from '../api.js';
import { useAuth } from '../auth/useAuth.js';
import { validateNewPassword } from '../validation.js';

// On the Garage page: change your password while logged in. Other devices
// are logged out; this one stays in. PUT /users/me/password.
export default function ChangePassword() {
  const { changePassword } = useAuth();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);

  async function save(event) {
    event.preventDefault();
    if (current === '') return setError('Enter your current password.');
    const problem = validateNewPassword(next);
    if (problem) return setError(problem.replace(/^Password/, 'New password'));
    setSaving(true);
    setError(null);
    try {
      await changePassword({ currentPassword: current, newPassword: next });
      setOpen(false);
      setCurrent('');
      setNext('');
      setMessage('Password changed. Any other devices have been logged out.');
    } catch (err) {
      if (!isSessionExpired(err)) setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="phone-setting" aria-labelledby="password-heading">
      <h2 id="password-heading">Password</h2>
      {message && <p className="success" role="status">{message}</p>}
      {!open ? (
        <button type="button" className="secondary small" onClick={() => { setOpen(true); setMessage(null); }}>Change password</button>
      ) : (
        <form onSubmit={save} noValidate className="phone-form">
          <label>
            Current password
            <input name="currentPassword" type="password" autoComplete="current-password" value={current}
                   onChange={(e) => setCurrent(e.target.value)} disabled={saving} />
          </label>
          <label>
            New password
            <input name="newPassword" type="password" autoComplete="new-password" value={next}
                   onChange={(e) => setNext(e.target.value)} disabled={saving} />
            <span className="muted">At least 8 characters</span>
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="card-actions">
            <button type="submit" className="small" disabled={saving}>{saving ? 'Saving…' : 'Save new password'}</button>
            <button type="button" className="quiet small" disabled={saving}
                    onClick={() => { setOpen(false); setCurrent(''); setNext(''); setError(null); }}>Cancel</button>
          </div>
        </form>
      )}
    </section>
  );
}
