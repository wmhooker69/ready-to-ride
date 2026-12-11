import { useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useResetOptions } from '../resetOptions.js';
import { useAuth } from '../auth/useAuth.js';
import PublicLayout, { Banner } from '../components/PublicLayout.jsx';
import { EMAIL_PATTERN, normalizePhone, PHONE_MESSAGE, validateNewPassword } from '../validation.js';

// Forgot password. The simple way: enter your email and we send a reset
// link (it opens /reset-password). If the server also has texting set up,
// "Reset by text instead" offers a code sent to the account's phone.
// GET /api/auth/reset-options says which ways work on this server.
export const RESET_NOTICE = 'Your password has been reset. Any other devices have been logged out.';

export default function ForgotPassword() {
  const { isLoggedIn } = useAuth();
  // Checked once: arriving logged in goes to the garage. Logging in here
  // (by text code) is handled by that form, which adds a note.
  const [arrivedLoggedIn] = useState(isLoggedIn);
  const options = useResetOptions(); // { email, sms }
  const [mode, setMode] = useState(null); // 'email' | 'sms'

  if (arrivedLoggedIn) return <Navigate to="/bikes" replace />;
  const current = mode ?? (options?.email ? 'email' : options?.sms ? 'sms' : null);

  return (
    <PublicLayout>
      <main id="main" className="auth-page">
        <Banner className="auth-banner" />
        <div className="road-line" aria-hidden="true" />
        <section className="card auth-card" aria-labelledby="forgot-heading">
          <h1 id="forgot-heading">Reset your password</h1>
          {!options && <p className="muted" aria-busy="true">Loading…</p>}
          {options && current === null && (
            <p className="error" role="alert">
              Password reset isn&apos;t available on this server right now. Please contact the site owner.
            </p>
          )}
          {current === 'email' && <EmailReset />}
          {current === 'sms' && <PhoneReset />}

          {options?.email && options?.sms && (
            <p className="reset-links">
              <button type="button" className="quiet" onClick={() => setMode(current === 'email' ? 'sms' : 'email')}>
                {current === 'email' ? 'Reset by text message instead' : 'Reset by email instead'}
              </button>
            </p>
          )}
          <p className="muted switch">Remembered it? <Link to="/login">Log in</Link></p>
        </section>
      </main>
    </PublicLayout>
  );
}

// Email: one box, one button. The reply is the same whether or not the
// email has an account.
function EmailReset() {
  const { requestResetLink } = useAuth();
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState(null);
  const [error, setError] = useState(null);
  const [sentTo, setSentTo] = useState(null);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (!EMAIL_PATTERN.test(email.trim())) {
      setFieldError('Enter the email you signed up with, for example ada@example.com');
      return;
    }
    setFieldError(null);
    setError(null);
    setBusy(true);
    try {
      setMessage(await requestResetLink(email.trim()));
      setSentTo(email.trim());
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (sentTo) {
    return (
      <>
        <p className="success" role="status">{message}</p>
        <p className="muted">Sent to <strong>{sentTo}</strong>. Open the email and tap <strong>Reset my password</strong>. Not there after a few minutes? Check your spam folder.</p>
        <p className="reset-links">
          <button type="button" className="quiet" onClick={() => { setSentTo(null); setMessage(null); }}>Send it again or use another email</button>
        </p>
      </>
    );
  }

  return (
    <>
      <p className="auth-lead">Enter the email you signed up with and we&apos;ll send you a link to choose a new password.</p>
      <form onSubmit={submit} noValidate>
        <label>
          Email
          <input name="email" type="email" autoComplete="email" value={email} disabled={busy}
                 onChange={(e) => { setEmail(e.target.value); setFieldError(null); }} />
          {fieldError && <span className="error field-error" role="alert">{fieldError}</span>}
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" disabled={busy} aria-busy={busy}>{busy ? 'Sending…' : 'Email me a reset link'}</button>
      </form>
    </>
  );
}

// Text message: the phone number on the account gets a 6-digit code.
function PhoneReset() {
  const { requestResetCode, resetPassword } = useAuth();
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

  if (resetDone) return <Navigate to="/bikes" replace state={{ notice: RESET_NOTICE }} />;

  async function run(work) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(err.message);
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
      setNotice(await requestResetCode(phone.trim()));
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

  if (step === 'phone') {
    return (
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
      </>
    );
  }

  return (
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
  );
}
