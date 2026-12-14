import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

// api.js runs in the browser; these tests run in Node, so give it the two
// browser pieces it uses: localStorage and window events.
function installBrowserStubs() {
  const store = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  });
  vi.stubGlobal('window', new EventTarget());
}

// A fake fetch that answers with this status and body (an object is sent as
// JSON, a string as-is), and records the request it got.
function answer(status, body) {
  // No body at all (not even "") when there is none: a 204 isn't allowed one.
  const text = body === undefined ? null : typeof body === 'string' ? body : JSON.stringify(body);
  const fetchMock = vi.fn(async () => new Response(text, { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

// Loads api.js fresh, so VITE_API_URL changes take effect.
async function loadApi() {
  vi.resetModules();
  return import('./api.js');
}

beforeEach(() => {
  installBrowserStubs();
  vi.stubEnv('VITE_API_URL', 'http://api.test/');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('requests', () => {
  test('uses VITE_API_URL (without a doubled slash) and returns the parsed JSON', async () => {
    const fetchMock = answer(200, [{ make: 'Can-Am' }]);
    const { api } = await loadApi();

    await expect(api('/api/bikes')).resolves.toEqual([{ make: 'Can-Am' }]);
    expect(fetchMock.mock.calls[0][0]).toBe('http://api.test/api/bikes');
  });

  test('falls back to http://localhost:4000 without VITE_API_URL', async () => {
    vi.stubEnv('VITE_API_URL', '');
    const fetchMock = answer(200, {});
    const { api } = await loadApi();

    await api('/health');
    expect(fetchMock.mock.calls[0][0]).toBe('http://localhost:4000/health');
  });

  test('adds the Bearer token from localStorage to every request', async () => {
    const fetchMock = answer(200, {});
    const { api, saveToken } = await loadApi();
    saveToken('abc.def.ghi');

    await api('/api/bikes');
    await api('/api/bikes', { method: 'POST', body: { make: 'Polaris' } });

    for (const [, init] of fetchMock.mock.calls) {
      expect(init.headers.get('Authorization')).toBe('Bearer abc.def.ghi');
    }
  });

  test('sends no Authorization header without a token, or with auth: false', async () => {
    const fetchMock = answer(200, {});
    const { api, saveToken } = await loadApi();

    await api('/health');
    saveToken('abc.def.ghi');
    await api('/api/auth/login', { method: 'POST', auth: false, body: {} });

    for (const [, init] of fetchMock.mock.calls) {
      expect(init.headers.has('Authorization')).toBe(false);
    }
  });

  test('sends a plain object as JSON with the right Content-Type', async () => {
    const fetchMock = answer(201, {});
    const { api } = await loadApi();

    await api('/api/bikes', { method: 'POST', body: { year: 2021 } });

    const [, init] = fetchMock.mock.calls[0];
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"year":2021}');
    expect(init.headers.get('Content-Type')).toBe('application/json');
  });

  test('leaves FormData alone so the browser sets the multipart boundary', async () => {
    const fetchMock = answer(200, {});
    const { api } = await loadApi();
    const form = new FormData();

    await api('/api/bikes/1/services/2/photo', { method: 'PUT', body: form });

    const [, init] = fetchMock.mock.calls[0];
    expect(init.body).toBe(form);
    expect(init.headers.has('Content-Type')).toBe(false);
  });

  test('an empty reply resolves to null', async () => {
    answer(204);
    const { api } = await loadApi();
    await expect(api('/x', { method: 'DELETE' })).resolves.toBeNull();
  });
});

describe('errors are always an Error with a friendly sentence', () => {
  // Every failure must reject with an ApiError whose message is a non-empty
  // string, never an object and never "[object Object]".
  async function failure(promise) {
    const err = await promise.then(() => null, (e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe('ApiError');
    expect(typeof err.message).toBe('string');
    expect(err.message.trim()).not.toBe('');
    expect(err.message).not.toMatch(/\[object|undefined|null|^\{/);
    return err;
  }

  test("uses the server's { message } for a 4xx", async () => {
    answer(400, { message: 'Year must be between 1900 and 2027' });
    const { api } = await loadApi();

    const err = await failure(api('/api/bikes', { method: 'POST', body: {} }));
    expect(err.message).toBe('Year must be between 1900 and 2027');
    expect(err.status).toBe(400);
  });

  test.each([
    ['a message that is an object', 400, { message: { field: 'year' } }],
    ['a message that is empty', 404, { message: '   ' }],
    ['an { error } instead of { message }', 409, { error: 'dup' }],
    ['no body at all', 403, undefined],
    ['an HTML error page', 400, '<html><body>Bad Request</body></html>'],
    ['JSON that is just a string', 429, '"slow down"'],
  ])('falls back to a friendly sentence for %s', async (label, status, body) => {
    answer(status, body);
    const { api } = await loadApi();

    const err = await failure(api('/api/bikes'));
    expect(err.status).toBe(status);
  });

  test('hides server details on a 5xx', async () => {
    answer(500, { message: 'Internal server error', stack: 'at Mongo...' });
    const { api, SERVER_PROBLEM_MESSAGE } = await loadApi();

    const err = await failure(api('/api/bikes'));
    expect(err.message).toBe(SERVER_PROBLEM_MESSAGE);
  });

  test('says the server could not be reached when fetch itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    const { api, NETWORK_MESSAGE } = await loadApi();

    const err = await failure(api('/api/bikes'));
    expect(err.message).toBe(NETWORK_MESSAGE);
    expect(err.status).toBe(0);
  });

  test('passes a cancelled request through as AbortError, which pages ignore', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new DOMException('aborted', 'AbortError'); }));
    const { api } = await loadApi();

    await expect(api('/api/bikes')).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('401 handling', () => {
  test('with a token: clears it, announces the expired session, and says so', async () => {
    answer(401, { message: 'Your login has expired. Please log in again.' });
    const { api, saveToken, getToken, isSessionExpired, SESSION_EXPIRED_EVENT, SESSION_EXPIRED_MESSAGE } = await loadApi();
    saveToken('old.token.here');
    const heard = vi.fn();
    window.addEventListener(SESSION_EXPIRED_EVENT, heard);

    const err = await api('/api/bikes').catch((e) => e);

    expect(err.message).toBe(SESSION_EXPIRED_MESSAGE);
    expect(isSessionExpired(err)).toBe(true);
    expect(getToken()).toBeNull();
    expect(heard).toHaveBeenCalledTimes(1);
  });

  test("without a token (wrong password at login): shows the server's message and logs nobody out", async () => {
    answer(401, { message: 'Invalid email or password.' });
    const { api, isSessionExpired, SESSION_EXPIRED_EVENT } = await loadApi();
    const heard = vi.fn();
    window.addEventListener(SESSION_EXPIRED_EVENT, heard);

    const err = await api('/api/auth/login', { method: 'POST', auth: false, body: {} }).catch((e) => e);

    expect(err.message).toBe('Invalid email or password.');
    expect(isSessionExpired(err)).toBe(false);
    expect(heard).not.toHaveBeenCalled();
  });
});

describe('timeout', () => {
  // A fetch that never answers on its own; it rejects only when aborted,
  // like the browser's. Records the signal it was given.
  function hang() {
    const fetchMock = vi.fn((url, { signal }) => new Promise((resolve, reject) => {
      const stop = () => reject(new DOMException('The operation was aborted.', 'AbortError'));
      if (signal?.aborted) stop();
      signal?.addEventListener('abort', stop);
    }));
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  afterEach(() => vi.useRealTimers());

  test('gives up with a friendly ApiError (status 0) when the server is too slow', async () => {
    vi.useFakeTimers();
    hang();
    const { api, ApiError, TIMEOUT_MESSAGE } = await loadApi();

    const call = api('/api/events', { auth: false, timeout: 75000 });
    const caught = call.catch((e) => e);
    await vi.advanceTimersByTimeAsync(74999);
    await vi.advanceTimersByTimeAsync(1);
    const err = await caught;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.message).toBe(TIMEOUT_MESSAGE);
    expect(err.status).toBe(0);
  });

  test('a reply before the timeout is returned as usual', async () => {
    vi.useFakeTimers();
    answer(200, [{ title: 'Bike night' }]);
    const { api } = await loadApi();

    await expect(api('/api/events', { timeout: 75000 })).resolves.toEqual([{ title: 'Bike night' }]);
    expect(vi.getTimerCount()).toBe(0); // timer cleared
  });

  test("the caller's own cancel is still an AbortError, not a timeout", async () => {
    vi.useFakeTimers();
    hang();
    const { api } = await loadApi();
    const controller = new AbortController();

    const caught = api('/api/events', { timeout: 75000, signal: controller.signal }).catch((e) => e);
    controller.abort();
    const err = await caught;
    expect(err.name).toBe('AbortError');
    expect(vi.getTimerCount()).toBe(0);
  });

  test('without a timeout, the caller signal is passed straight to fetch', async () => {
    const fetchMock = answer(200, {});
    const { api } = await loadApi();
    const controller = new AbortController();

    await api('/api/events', { signal: controller.signal });
    expect(fetchMock.mock.calls[0][1].signal).toBe(controller.signal);
  });
});
