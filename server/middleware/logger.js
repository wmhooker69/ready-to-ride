import morgan from 'morgan';

// Logs when each request arrives, then passes it on to the next middleware.
// req.path never includes the query string.
export function requestTimer(req, res, next) {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
}

// One line per finished request: method, path, status, time, size.
// The path only, never the query string: links such as
// /api/email/unsubscribe?u=...&t=<token> carry secrets there, and the logs
// on Render are not the place for them. Request bodies are never logged.
// (Pen test, 2026-12-14: morgan('dev') logged the full URL, token included.)
morgan.token('path-only', (req) => (req.originalUrl || req.url).split('?')[0]);
export const REQUEST_LOG_FORMAT = ':method :path-only :status :response-time ms - :res[content-length]';

// options.stream lets the tests capture the lines instead of printing them.
export const requestLogger = (options = {}) => morgan(REQUEST_LOG_FORMAT, options);
