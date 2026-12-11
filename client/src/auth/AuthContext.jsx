import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, ApiError, clearToken, getToken, saveToken, SESSION_EXPIRED_EVENT } from '../api.js';
import { AuthContext } from './authContextObject.js';

// Who is logged in, and the actions that change it. Read it with useAuth()
// (src/auth/useAuth.js):
//
//   const { user, isLoggedIn, endedBy, login, signup, logout } = useAuth();
//
// endedBy says why the last session ended: 'logout' (the rider chose to),
// 'expired' (the server refused the token), or null.
//
//   await login(email, password)                  -> the user, or throws ApiError
//   await signup({ displayName, email, password, phone }) -> the user, or throws ApiError
//   await requestResetLink(email)                -> the server's message (a link is emailed)
//   await resetWithLink({ token, password })      -> the user (logged in), or throws ApiError
//   await changePassword({ currentPassword, newPassword }) -> the user (new token; others logged out)
//   await requestResetCode(phone)                 -> the server's message (a code is texted)
//   await resetPassword({ phone, code, password }) -> the user (logged in), or throws ApiError
//   logout()

// The user ({ id, email, displayName, role }) is saved next to the token so
// a reload can still greet the rider by name.
const USER_KEY = 'user';

// Seconds-since-1970 expiry from a JWT, or null if it can't be read. The
// payload is only decoded here, not verified: that's the server's job. It's
// just so an expired token doesn't count as logged in.
function tokenExpiry(token) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { exp } = JSON.parse(atob(part));
    return typeof exp === 'number' ? exp : null;
  } catch {
    return null;
  }
}

// The saved session, or null if there's no token or it has run out.
function loadSession() {
  const token = getToken();
  if (!token) return null;
  const exp = tokenExpiry(token);
  if (exp === null || exp * 1000 <= Date.now()) {
    clearSession();
    return null;
  }
  let user = null;
  try {
    user = JSON.parse(localStorage.getItem(USER_KEY));
  } catch {
    user = null;
  }
  return { token, user };
}

function clearSession() {
  clearToken();
  localStorage.removeItem(USER_KEY);
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(loadSession);
  const [endedBy, setEndedBy] = useState(null);

  const endSession = useCallback((reason) => {
    clearSession();
    setSession(null);
    setEndedBy(reason);
  }, []);
  const logout = useCallback(() => endSession('logout'), [endSession]);

  useEffect(() => {
    // api.js got a 401 on a logged-in request: the token is no good.
    const onExpired = () => endSession('expired');
    // Logged in or out in another tab: follow it here too.
    const onStorage = (event) => {
      if (event.key === null || event.key === 'token' || event.key === USER_KEY) setSession(loadSession());
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
      window.removeEventListener('storage', onStorage);
    };
  }, [endSession]);

  // Both routes answer { token, user }: save them and we're logged in.
  const startSession = useCallback((data) => {
    if (typeof data?.token !== 'string' || !data.user) {
      throw new ApiError('The server sent an unexpected reply. Please try again.', 200);
    }
    saveToken(data.token);
    localStorage.setItem(USER_KEY, JSON.stringify(data.user));
    setSession({ token: data.token, user: data.user });
    setEndedBy(null);
    return data.user;
  }, []);

  const login = useCallback(
    async (email, password) =>
      // auth: false: a 401 here means "wrong password", not "session expired".
      startSession(await api('/api/auth/login', { method: 'POST', auth: false, body: { email, password } })),
    [startSession]
  );

  const signup = useCallback(
    async ({ displayName, email, password, phone }) =>
      startSession(await api('/api/auth/signup', {
        method: 'POST',
        auth: false,
        body: { displayName, email, password, ...(phone ? { phone } : {}) },
      })),
    [startSession]
  );

  // Forgotten password, the simple way: email a link...
  const requestResetLink = useCallback(
    async (email) => (await api('/api/auth/forgot-password-email', { method: 'POST', auth: false, body: { email } }))?.message,
    []
  );
  // ...and the link's token plus a new password log the rider in.
  const resetWithLink = useCallback(
    async ({ token, password }) =>
      startSession(await api('/api/auth/reset-password-email', { method: 'POST', auth: false, body: { token, password } })),
    [startSession]
  );
  // Logged in: change it. The reply's fresh token keeps this device in.
  const changePassword = useCallback(
    async ({ currentPassword, newPassword }) =>
      startSession(await api('/users/me/password', { method: 'PUT', body: { currentPassword, newPassword } })),
    [startSession]
  );

  // Forgotten password: text a code to the account's phone...
  const requestResetCode = useCallback(
    async (phone) => (await api('/api/auth/forgot-password', { method: 'POST', auth: false, body: { phone } }))?.message,
    []
  );
  // ...then the code and a new password log the rider straight in.
  const resetPassword = useCallback(
    async ({ phone, code, password }) =>
      startSession(await api('/api/auth/reset-password', { method: 'POST', auth: false, body: { phone, code, password } })),
    [startSession]
  );

  const value = useMemo(
    () => ({ user: session?.user ?? null, isLoggedIn: session !== null, endedBy, login, signup, logout, requestResetCode, resetPassword, requestResetLink, resetWithLink, changePassword }),
    [session, endedBy, login, signup, logout, requestResetCode, resetPassword, requestResetLink, resetWithLink, changePassword]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
