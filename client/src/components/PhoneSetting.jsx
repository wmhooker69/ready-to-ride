import { useEffect, useState } from 'react';
import { api, isSessionExpired } from '../api.js';
import { useResetOptions } from '../resetOptions.js';
import { formatPhone, normalizePhone, PHONE_MESSAGE } from '../validation.js';

// On the Garage page: the mobile number used to reset a forgotten password
// by text. Adding, changing or removing it needs the current password.
// GET /users/me, PUT /users/me/phone { phone, password }.
export default function PhoneSetting() {
  const [phone, setPhone] = useState(undefined); // undefined while loading
  const [loadError, setLoadError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);
  const options = useResetOptions();

  useEffect(() => {
    const controller = new AbortController();
    api('/users/me', { signal: controller.signal })
      .then((me) => { setLoadError(null); setPhone(me?.phone ?? null); })
      // A failed load is an error, not "no phone saved".
      .catch((err) => { if (err.name !== 'AbortError' && !isSessionExpired(err)) setLoadError(err.message); });
    return () => controller.abort();
  }, [attempt]);

  async function save(event, remove = false) {
    event.preventDefault();
    if (!remove && normalizePhone(draft) === null) return setError(PHONE_MESSAGE);
    if (password === '') return setError(`Enter your password to ${remove ? 'remove' : 'save'} your phone number.`);
    setSaving(true);
    setError(null);
    try {
      const me = await api('/users/me/phone', { method: 'PUT', body: { phone: remove ? '' : draft.trim(), password } });
      setPhone(me?.phone ?? null);
      setEditing(false);
      setPassword('');
      setMessage(me?.phone ? 'Phone number saved. You can use it to reset your password.' : 'Phone number removed.');
    } catch (err) {
      if (!isSessionExpired(err)) setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  // Texting isn't set up on this server: nothing to offer (unless a number
  // was saved earlier, which can still be changed or removed).
  if (options === null || (!options.sms && !phone)) return null;
  if (loadError) {
    return (
      <section className="phone-setting" role="alert">
        <p className="error">Couldn&apos;t load your phone setting. {loadError}</p>
        <button type="button" className="small"
                onClick={() => { setLoadError(null); setAttempt((n) => n + 1); }}>Try again</button>
      </section>
    );
  }
  if (phone === undefined) return <p className="phone-setting muted" aria-busy="true">Loading your phone setting…</p>;

  return (
    <section className="phone-setting" aria-labelledby="phone-heading">
      <h2 id="phone-heading">Phone for password reset</h2>
      {!editing ? (
        <>
          <p className="muted">
            {phone
              ? <>If you forget your password, we&apos;ll text a code to <strong>{formatPhone(phone)}</strong>.</>
              : 'Add your mobile number so you can reset a forgotten password by text.'}
          </p>
          {message && <p className="success" role="status">{message}</p>}
          <button type="button" className="secondary small"
                  onClick={() => { setEditing(true); setDraft(phone ? formatPhone(phone) : ''); setMessage(null); setError(null); }}>
            {phone ? 'Change phone number' : 'Add phone number'}
          </button>
        </>
      ) : (
        <form onSubmit={(e) => save(e)} noValidate className="phone-form">
          <label>
            Mobile phone
            <input name="newPhone" type="tel" autoComplete="tel" inputMode="tel" placeholder="910-555-1234"
                   value={draft} onChange={(e) => setDraft(e.target.value)} disabled={saving} />
          </label>
          <label>
            Your password
            <input name="currentPassword" type="password" autoComplete="current-password"
                   value={password} onChange={(e) => setPassword(e.target.value)} disabled={saving} />
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="card-actions">
            <button type="submit" className="small" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
            <button type="button" className="quiet small" disabled={saving}
                    onClick={() => { setEditing(false); setPassword(''); setError(null); }}>Cancel</button>
            {phone && (
              <button type="button" className="quiet danger small" disabled={saving} onClick={(e) => save(e, true)}>
                Remove number
              </button>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
