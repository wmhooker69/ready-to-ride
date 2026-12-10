// Talking to the RideReady API.
//
//   const bikes = await api('/api/bikes');
//   const bike  = await api('/api/bikes', { method: 'POST', body: { make: 'Can-Am', ... } });
//
// api() resolves to the parsed JSON reply. If anything goes wrong it throws
// an ApiError whose .message is always a plain sentence for the rider
// (never an object, never "[object Object]"), with .status for code that
// needs to tell cases apart (e.g. 404).

// Where the API runs. Set VITE_API_URL in client/.env to change it.
export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/+$/, '');

// ---- Token storage -------------------------------------------------------------
// The JWT from login/signup, kept in localStorage so it survives a reload.
// AuthContext is the only thing that should save or clear it.
const TOKEN_KEY = 'token';
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const saveToken = (token) => localStorage.setItem(TOKEN_KEY, token);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

// Fired on window when the server rejects our token (expired, or the
// account is gone). AuthContext listens and logs the rider out, and
// ProtectedRoute then sends them to /login.
export const SESSION_EXPIRED_EVENT = 'rideready:session-expired';

// ---- Errors --------------------------------------------------------------------

export class ApiError extends Error {
  constructor(message, status, { sessionExpired = false } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status; // HTTP status, or 0 when the server couldn't be reached
    this.sessionExpired = sessionExpired;
  }
}

// True for the error thrown when a logged-in request got 401. The rider is
// already being sent to /login, so pages can ignore it instead of showing it.
export const isSessionExpired = (err) => err instanceof ApiError && err.sessionExpired;

export const NETWORK_MESSAGE = "Couldn't reach the server. Check your connection and try again.";
export const SERVER_PROBLEM_MESSAGE = 'Something went wrong on our side. Please try again in a moment.';
export const SESSION_EXPIRED_MESSAGE = 'Your session has expired. Please log in again.';

// Used when the reply has no usable { message }.
const FALLBACK_MESSAGES = {
  400: 'Something in that request was not right. Please check it and try again.',
  401: 'Please log in to continue.',
  403: "You don't have permission to do that.",
  404: "We couldn't find that.",
  409: 'That already exists.',
  413: 'That is too large to upload.',
  429: 'Too many attempts. Please wait a minute and try again.',
};

// The sentence to show for a failed reply. The server's { message } is
// written for riders, so it's used when it's a real, non-empty string. 5xx
// messages are not shown: they describe server problems, not the rider's.
export function friendlyMessage(status, data) {
  if (status >= 500) return SERVER_PROBLEM_MESSAGE;
  const message = data?.message;
  if (typeof message === 'string' && message.trim() !== '') return message.trim();
  return FALLBACK_MESSAGES[status] ?? `Something went wrong (error ${status}). Please try again.`;
}

// ---- The wrapper ---------------------------------------------------------------

/**
 * Calls the API and resolves to the parsed JSON reply (null if empty).
 *
 * Options:
 *   method  'GET' (default), 'POST', 'PUT', 'DELETE', ...
 *   body    a plain object (sent as JSON), a FormData (file upload), or a string
 *   auth    false to leave the token off (login, signup, public routes);
 *           a 401 is then the server's answer ("wrong password"), not an
 *           expired session
 *   signal  an AbortController signal, to cancel when a page closes
 *
 * Throws ApiError with a friendly .message for every failure. A cancelled
 * request rejects with the browser's AbortError, which callers ignore.
 */
export async function api(path, { method = 'GET', body, auth = true, signal, headers } = {}) {
  const requestHeaders = new Headers(headers);
  let payload = body;

  // Plain objects become JSON. FormData is left alone so the browser can
  // set multipart/form-data with its boundary.
  if (body !== undefined && body !== null && typeof body === 'object' && !(body instanceof FormData)) {
    payload = JSON.stringify(body);
    requestHeaders.set('Content-Type', 'application/json');
  } else if (typeof body === 'string' && !requestHeaders.has('Content-Type')) {
    requestHeaders.set('Content-Type', 'application/json');
  }

  const token = auth ? getToken() : null;
  if (token) requestHeaders.set('Authorization', `Bearer ${token}`);

  let res;
  try {
    res = await fetch(`${API_URL}${path}`, { method, headers: requestHeaders, body: payload, signal });
  } catch (err) {
    if (err?.name === 'AbortError') throw err; // cancelled on purpose
    throw new ApiError(NETWORK_MESSAGE, 0);
  }

  // Read the reply as text first, so an empty or non-JSON reply (an HTML
  // error page from a proxy, say) can't crash us.
  let data = null;
  try {
    const text = await res.text();
    data = text ? JSON.parse(text) : null;
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    data = null;
  }

  if (res.ok) return data;

  // We sent a token and the server refused it: the session is over.
  if (res.status === 401 && token) {
    clearToken();
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    throw new ApiError(SESSION_EXPIRED_MESSAGE, 401, { sessionExpired: true });
  }

  throw new ApiError(friendlyMessage(res.status, data), res.status);
}
