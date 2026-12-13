import { useEffect, useState } from 'react';
import { api, isSessionExpired } from '../api.js';

// On the Garage page: turn the seasonal emails (October winterizing, March
// de-winterizing) on or off. GET /users/me, PUT /users/me/preferences.
export default function EmailPreferences() {
  const [state, setState] = useState({ status: 'loading' });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api('/users/me', { signal: controller.signal })
      .then((me) => setState({ status: 'ready', on: Boolean(me?.seasonalEmails) }))
      .catch((err) => {
        if (err.name === 'AbortError' || isSessionExpired(err)) return;
        setState({ status: 'error', message: err.message });
      });
    return () => controller.abort();
  }, [attempt]);

  async function change(event) {
    const on = event.target.checked;
    setSaving(true);
    setMessage(null);
    try {
      const me = await api('/users/me/preferences', { method: 'PUT', body: { seasonalEmails: on } });
      setState({ status: 'ready', on: Boolean(me.seasonalEmails) });
      setMessage({ ok: true, text: me.seasonalEmails ? 'Seasonal emails are on.' : 'Seasonal emails are off.' });
    } catch (err) {
      if (!isSessionExpired(err)) setMessage({ ok: false, text: err.message });
    } finally {
      setSaving(false);
    }
  }

  if (state.status === 'loading') {
    return <p className="email-prefs muted" aria-busy="true">Loading your email setting…</p>;
  }
  if (state.status === 'error') {
    return (
      <div className="email-prefs" role="alert">
        <p className="error">Couldn&apos;t load your email setting. {state.message}</p>
        <button type="button" className="small"
                onClick={() => { setState({ status: 'loading' }); setAttempt((n) => n + 1); }}>Try again</button>
      </div>
    );
  }

  return (
    <section className="email-prefs" aria-label="Email preferences">
      <label className="check">
        <input type="checkbox" name="seasonalEmails" checked={state.on} onChange={change} disabled={saving} />
        Email me seasonal checklists: winterizing in October, de-winterizing in March
      </label>
      {message && <p className={message.ok ? 'success' : 'error'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
    </section>
  );
}
