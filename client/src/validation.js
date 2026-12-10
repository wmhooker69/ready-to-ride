// Same rules as the server (server/routes/auth.js and models/User.js), so
// the form catches mistakes before sending. The server still checks too.

// Same pattern as EMAIL_PATTERN in the server's models/User.js.
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const PASSWORD_MIN = 8;
// bcrypt only uses the first 72 bytes, so the server refuses longer ones.
export const PASSWORD_MAX_BYTES = 72;
export const NAME_MAX = 100;

const byteLength = (text) => new TextEncoder().encode(text).length;

// Returns { field: message } for every problem; empty object means valid.
export function validateSignup({ displayName, email, password }) {
  const errors = {};

  if (displayName.trim() === '') errors.displayName = 'Display name is required';
  else if (displayName.trim().length > NAME_MAX) {
    errors.displayName = `Display name must be ${NAME_MAX} characters or fewer`;
  }

  if (email.trim() === '') errors.email = 'Email is required';
  else if (!EMAIL_PATTERN.test(email.trim())) {
    errors.email = 'Enter a valid email address, for example ada@example.com';
  }

  if (password === '') errors.password = 'Password is required';
  else if (password.length < PASSWORD_MIN) {
    errors.password = `Password must be at least ${PASSWORD_MIN} characters (yours has ${password.length})`;
  } else if (byteLength(password) > PASSWORD_MAX_BYTES) {
    errors.password = `Password must be ${PASSWORD_MAX_BYTES} characters or fewer`;
  }

  return errors;
}
