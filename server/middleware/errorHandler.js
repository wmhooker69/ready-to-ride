import multer from 'multer';
import { MAX_IMAGE_BYTES } from './upload.js';
import { HttpError } from '../utils/httpError.js';

export const PHONE_TAKEN = 'That phone number is already on another account.';

// Central error handler: must be registered after all routes. Express
// recognizes it by its four arguments. Every error in the API ends up here
// and every reply has the same shape:
//
//   { "message": "<plain-language explanation>" }
//
// Caller mistakes get a 4xx with a message written for them. Anything
// unexpected is logged in full on the server and gets a generic 500: never
// err.message or the stack trace, which can leak internals.
export function errorHandler(err, req, res, next) {
  // The reply already started (e.g. mid-stream): Express's default handler
  // is the only safe thing left to do.
  if (res.headersSent) return next(err);

  const { status, message } = describe(err);
  if (status >= 500) console.error(err);
  res.status(status).json({ message });
}

// Works out the status and message for an error.
function describe(err) {
  // Raised on purpose by our own routes and middleware.
  if (err instanceof HttpError) {
    return { status: err.status, message: err.message };
  }

  // File uploads (multer). Every upload route sends its errors here.
  if (err instanceof multer.MulterError) {
    switch (err.code) {
      case 'LIMIT_FILE_SIZE':
        return { status: 413, message: `File is too large. The limit is ${MAX_IMAGE_BYTES / 1024 / 1024} MB.` };
      case 'LIMIT_UNEXPECTED_FILE':
        return { status: 400, message: `Unexpected file field "${err.field}". Send the file in the field named "image".` };
      case 'LIMIT_FILE_COUNT':
        return { status: 400, message: 'Send only one file.' };
      default:
        // Other multer limits (too many fields, field too long, ...).
        return { status: 400, message: `Upload could not be read: ${err.message}` };
    }
  }

  // Rejected by the type whitelist in middleware/upload.js.
  if (err.code === 'UNSUPPORTED_FILE_TYPE') {
    return { status: 400, message: err.message };
  }

  // express.json() could not parse the body, e.g. a missing quote or comma.
  if (err.type === 'entity.parse.failed') {
    return { status: 400, message: 'Request body is not valid JSON. Check for missing quotes, commas, or brackets.' };
  }

  // Body over express.json()'s size limit (100kb by default).
  if (err.type === 'entity.too.large') {
    return { status: 413, message: 'Request body is too large' };
  }

  // Other body problems express.json() flags as the caller's fault (bad charset, etc.).
  if (err.status >= 400 && err.status < 500 && err.expose) {
    return { status: err.status, message: 'The request body could not be read. Send JSON with Content-Type: application/json.' };
  }

  // Backstop: a schema rule failed. Route checks normally catch these first.
  // Our schemas' own messages are written for callers and pass through;
  // Mongoose's built-in ones ("Cast to Number failed for value ... at path
  // ... for model ...") name models and echo raw values, so those become a
  // plain sentence about the field.
  if (err.name === 'ValidationError') {
    return { status: 400, message: Object.values(err.errors).map(fieldMessage).join('. ') };
  }

  // Backstop: an id or value could not be converted, e.g. /tasks/abc.
  if (err.name === 'CastError') {
    return { status: 400, message: `The ${err.path ?? 'id'} value is not valid` };
  }

  // Backstop: a unique index refused a duplicate, e.g. two signups with the
  // same email at the same moment.
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue ?? {})[0];
    if (field === 'phone') return { status: 409, message: PHONE_TAKEN };
    return { status: 409, message: field === 'email' ? 'Email already registered.' : 'That record already exists.' };
  }

  return { status: 500, message: 'Internal server error' };
}

// One field's schema error, safe to show: ours as written, Mongoose's own
// (casts, and default messages that mention paths or models) as a plain sentence.
const MONGOOSE_WORDING = /Cast to|for model|Path `|for path|`.*` is (not a valid|invalid)|is (less|more) than minimum|exceeds the maximum/;
function fieldMessage(e) {
  if (e.name === 'CastError' || MONGOOSE_WORDING.test(e.message)) return `The ${e.path ?? 'value'} value is not valid`;
  return e.message;
}
