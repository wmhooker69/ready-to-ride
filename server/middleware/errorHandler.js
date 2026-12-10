import multer from 'multer';
import { MAX_IMAGE_BYTES } from './upload.js';

// Error handler: must be registered after all routes. Express recognizes it by
// its four arguments. Logs the full error on the server. Caller mistakes get a
// plain-language 4xx; anything else gets a generic 500 (never err.message or
// the stack trace, which can leak internals).
export function errorHandler(err, req, res, next) {
  // File uploads (multer). Every upload route sends its errors here.
  if (err instanceof multer.MulterError) {
    switch (err.code) {
      case 'LIMIT_FILE_SIZE':
        return res.status(413).json({ error: `File is too large. The limit is ${MAX_IMAGE_BYTES / 1024 / 1024} MB.` });
      case 'LIMIT_UNEXPECTED_FILE':
        return res.status(400).json({ error: `Unexpected file field "${err.field}". Send the file in the field named "image".` });
      case 'LIMIT_FILE_COUNT':
        return res.status(400).json({ error: 'Send only one file.' });
      default:
        // Other multer limits (too many fields, field too long, ...).
        return res.status(400).json({ error: `Upload could not be read: ${err.message}` });
    }
  }
  // Rejected by the type whitelist in middleware/upload.js.
  if (err.code === 'UNSUPPORTED_FILE_TYPE') {
    return res.status(400).json({ error: err.message });
  }

  // express.json() could not parse the body, e.g. a missing quote or comma.
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Request body is not valid JSON. Check for missing quotes, commas, or brackets.' });
  }

  // Body over express.json()'s size limit (100kb by default).
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request body is too large' });
  }

  // Other body problems express.json() flags as the caller's fault (bad charset, etc.).
  if (err.status >= 400 && err.status < 500 && err.expose) {
    return res.status(err.status).json({ error: 'The request body could not be read. Send JSON with Content-Type: application/json.' });
  }

  // Backstop: a schema rule failed. Our own route checks normally catch these
  // first; the schema messages are written for callers, so pass them through.
  if (err.name === 'ValidationError') {
    const messages = Object.values(err.errors).map((e) => e.message);
    return res.status(400).json({ error: messages.join('. ') });
  }

  // Backstop: an id or value could not be converted, e.g. /tasks/abc.
  if (err.name === 'CastError') {
    return res.status(400).json({ error: 'Task id is not valid' });
  }

  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
}
