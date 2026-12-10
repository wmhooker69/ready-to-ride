import { validationResult } from 'express-validator';
import { HttpError } from '../utils/httpError.js';

// Runs after a list of express-validator checks (see routes/auth.js). If any
// failed, the first problem goes to the central error handler as
// 400 { message }; otherwise the route runs.
//
//   router.post('/signup', signupRules, validate, handler)
export function validate(req, res, next) {
  const result = validationResult(req);
  if (result.isEmpty()) return next();

  // Checks run in the order the fields are listed, so this is the first
  // field's first problem: one clear thing to fix at a time.
  next(new HttpError(400, result.array()[0].msg));
}
