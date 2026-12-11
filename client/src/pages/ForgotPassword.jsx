import { useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../auth/useAuth.js';
import PublicLayout, { Banner } from '../components/PublicLayout.jsx';
import { normalizePhone, PHONE_MESSAGE, validateNewPassword } from '../validation.js';

// Forgot password: reset it with a code texted to the phone number on the
// account. Step 1 asks for the number; step 2 takes the code and a new
// password, then logs the rider straight in. Knowing the number isn't
// enough on its own: only whoever has the phone gets the code.
const RESET_NOTICE = 'Your password has been reset. Any other devices have been logged out.';

export default function ForgotPassword() {
  const { isLoggedIn, requestResetCode, resetPassword } = useAuth();
  const [step, setStep] = useState('phone'); // 'phone' | 'code'
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  const inFlight = useRef(false);

  // Logged in (already, or by the reset just now): off to the garage, with a
  // note when it was the reset. This one redirect handles both, so the note
  // can't be lost to a second, competing navigation.
  if (isLoggedIn && !busy) {
    return <Navigate to="/bikes" replace state={resetDone ? { notice: RESET_NOTICE } : undefined} />;
  }

  async function run(work) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(err.message); // always a plain sentence from api.js
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function sendCode(event) {
    event?.preventDefault();
    if (normalizePhone(phone) === null) {
      setFieldErrors({ phone: PHONE_MESSAGE });
      return;
    }
    setFieldErrors({});
    run(async () => {
      const message = await requestResetCode(phone.trim());
      setNotice(message);
      setStep('code');
    });
  }

  function reset(event) {
    event.preventDefault();
    const problems = {};
    if (!/^\d{4,10}$/.test(code.trim())) problems.code = 'Enter the 6-digit code from the text message';
    const passwordError = validateNewPassword(password);
    if (passwordError) problems.password = passwordError;
    setFieldErrors(problems);
    if (Object.keys(problems).length > 0) return;
    run(async () => {
      await resetPassword({ phone: phone.trim(), code: code.trim(), password });
      setResetDone(true);
    });
  }

  return (
    <PublicLayout>
      <main id="main" className="auth-page">
        <Banner className="auth-banner" />
        <div className="road-line" aria-hidden="true" />
        <section className="card auth-card" aria-labelledby="forgot-heading">
          <h1 id="forgot-heading">Reset your password</h1>

          {step === 'phone' ? (
            <>
              <p className="auth-lead">Enter the mobile number on your account and we&apos;ll text you a code.</p>
              <form onSubmit={sendCode} noValidate>
                <label>
                  Mobile phone
                  <input name="phone" type="tel" autoComplete="tel" inputMode="tel" placeholder="910-555-1234"
                         value={phone} onChange={(e) => { setPhone(e.target.value); setFieldErrors({}); }} disabled={busy} />
                  {fieldErrors.phone && <span className="error field-error" role="alert">{fieldErrors.phone}</span>}
                </label>
                {error && <p className="error" role="alert">{error}</p>}
                <button type="submit" disabled={busy} aria-busy={busy}>{busy ? 'Sending…' : 'Text me a code'}</button>
              </form>
              <p className="muted switch">
                No phone on your account? Log in and add one in My garage, or ask the site owner for help.
              </p>
            </>
          ) : (
            <>
              {notice && <p className="success" role="status">{notice}</p>}
              <form onSubmit={reset} noValidate>
                <label>
                  Code from the text
                  <input name="code" autoComplete="one-time-code" inputMode="numeric" maxLength={10}
                         value={code} onChange={(e) => { setCode(e.target.value); setFieldErrors((f) => ({ ...f, code: undefined })); }} disabled={busy} />
                  {fieldErrors.code && <span className="error field-error" role="alert">{fieldErrors.code}</span>}
                </label>
                <label>
                  New password
                  <input name="password" type="password" autoComplete="new-password" value={password}
                         onChange={(e) => { setPassword(e.target.value); setFieldErrors((f) => ({ ...f, password: undefined })); }} disabled={busy} />
                  {fieldErrors.password
                    ? <span className="error field-error" role="alert">{fieldErrors.password}</span>
                    : <span className="muted">At least 8 characters</span>}
                </label>
                {error && <p className="error" role="alert">{error}</p>}
                <button type="submit" disabled={busy} aria-busy={busy}>{busy ? 'Saving…' : 'Reset password and log in'}</button>
              </form>
              <div className="reset-links">
                <button type="button" className="quiet" onClick={() => sendCode()} disabled={busy}>Text me a new code</button>
                <button type="button" className="quiet" disabled={busy}
                        onClick={() => { setStep('phone'); setCode(''); setNotice(null); setError(null); }}>
                  Use a different number
                </button>
              </div>
            </>
          )}

          <p className="muted switch">Remembered it? <Link to="/login">Log in</Link></p>
        </section>
      </main>
    </PublicLayout>
  );
}
