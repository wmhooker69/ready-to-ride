// Error handler: must be registered after all routes. Express recognizes it by
// its four arguments. Logs the full error on the server, but sends the caller
// only a generic message (never err.message or the stack trace).
export function errorHandler(err, req, res, next) {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
}
