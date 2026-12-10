// An error that knows which HTTP status to send. Throw it, or pass it to
// next(), anywhere in a route or middleware; the central error handler
// (middleware/errorHandler.js) turns it into  res.status(status).json({ message }).
//
//   throw new HttpError(404, 'Bike not found');
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}
