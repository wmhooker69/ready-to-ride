// The web client's address(es), from CLIENT_URL. Used for CORS (which
// websites may call this API from a browser) and for links in emails.
//
//   CLIENT_URL=https://ready-to-ride-six.vercel.app
//   CLIENT_URL=https://ready-to-ride-six.vercel.app,http://localhost:5173
//
// Read the same way everywhere: split on commas, spaces and trailing slashes
// removed (a browser's Origin never ends in "/", so a pasted
// "https://site.app/" would otherwise never match). "*" is refused: the API
// never allows every website. Without CLIENT_URL, the Vite dev client
// (http://localhost:5173) is allowed.
export const DEFAULT_CLIENT_URL = 'http://localhost:5173';

export function clientOrigins(value = process.env.CLIENT_URL) {
  const origins = String(value ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => origin !== '' && origin !== '*');
  return origins.length > 0 ? origins : [DEFAULT_CLIENT_URL];
}

// Where links in emails and the API's home page point: the first origin.
export const clientBase = (value = process.env.CLIENT_URL) => clientOrigins(value)[0];
