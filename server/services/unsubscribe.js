import crypto from 'node:crypto';

// Unsubscribe links: /api/email/unsubscribe?u=<userId>&t=<token>. The token
// is an HMAC of the user id, so a link only works for the account it was
// made for and can't be guessed or edited to unsubscribe someone else. It
// needs no login, so it works straight from an email.

function secret() {
  const key = process.env.JWT_SECRET;
  if (!key) throw new Error('JWT_SECRET is not set');
  return key;
}

export function unsubscribeToken(userId) {
  return crypto.createHmac('sha256', secret()).update(`unsubscribe:seasonal:${userId}`).digest('base64url');
}

export function isValidUnsubscribeToken(userId, token) {
  if (typeof userId !== 'string' || typeof token !== 'string') return false;
  const expected = Buffer.from(unsubscribeToken(userId));
  const given = Buffer.from(token);
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

export const unsubscribeUrl = (apiBase, userId) =>
  `${apiBase.replace(/\/+$/, '')}/api/email/unsubscribe?${new URLSearchParams({ u: String(userId), t: unsubscribeToken(String(userId)) })}`;
