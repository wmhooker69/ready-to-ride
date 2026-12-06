// Logs when each request arrives, then passes it on to the next middleware.
export function requestTimer(req, res, next) {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
}
