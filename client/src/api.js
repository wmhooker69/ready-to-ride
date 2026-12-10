// Where the first-server API runs. Override with VITE_API_URL in .env.
export const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000';

// The JWT from POST /login, kept in localStorage so it survives a reload.
const TOKEN_KEY = 'token';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const saveToken = (token) => localStorage.setItem(TOKEN_KEY, token);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

// Thrown after a 401 has cleared the token and started the redirect, so
// callers stop instead of treating it as an ordinary error.
export class SessionExpiredError extends Error {
  constructor() {
    super('Your session has expired. Please log in again.');
    this.name = 'SessionExpiredError';
  }
}

/**
 * fetch() for the API: apiFetch('/tasks'), apiFetch('/tasks', { method: 'POST', body }).
 *
 * - Prefixes the path with API_URL.
 * - Adds "Authorization: Bearer <token>" when a token is stored.
 * - On 401: clears the token, sends the user to /login, and throws
 *   SessionExpiredError.
 * - Returns the Response for every other status; check res.ok yourself.
 *
 * Pass { auth: false } for /login and /signup: they send no token, and their
 * 401 means "wrong password", which the form shows, not "log in again".
 */
export async function apiFetch(path, { auth = true, ...options } = {}) {
  const headers = new Headers(options.headers);

  // A string body is JSON from JSON.stringify: label it, or express.json()
  // on the server won't parse it and req.body comes through empty.
  if (typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const token = getToken();
  if (auth && token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${API_URL}${path}`, { ...options, headers });

  if (auth && res.status === 401) {
    clearToken();
    // Full page load, so no stale state from the old session survives.
    // Skipped if already on /login, so it can never loop.
    if (window.location.pathname !== '/login') {
      window.location.replace('/login');
    }
    throw new SessionExpiredError();
  }

  return res;
}
