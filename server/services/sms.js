// One-time codes by text message, through Twilio Verify
// (https://www.twilio.com/docs/verify). Twilio makes the code, texts it,
// and checks it: codes expire after 10 minutes and allow 5 tries, so the
// codes are never stored here. Plain fetch, no extra package. Settings:
//   TWILIO_ACCOUNT_SID          starts with AC
//   TWILIO_AUTH_TOKEN
//   TWILIO_VERIFY_SERVICE_SID   starts with VA (Twilio console: Verify > Services)
// Without all three, isSmsConfigured() is false and nothing is sent.

export const VERIFY_BASE = 'https://verify.twilio.com/v2/Services';
const TIMEOUT_MS = 10_000;

export const isSmsConfigured = () =>
  Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_VERIFY_SERVICE_SID);

async function verifyRequest(path, fields) {
  const auth = Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${VERIFY_BASE}/${process.env.TWILIO_VERIFY_SERVICE_SID}/${path}`, {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(fields),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => null);
    return { status: res.status, data };
  } catch (error) {
    if (error.name === 'AbortError') throw new Error(`Text service did not answer within ${TIMEOUT_MS / 1000} seconds`);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

// Texts a code to `phone` (E.164). Throws if Twilio refused.
export async function sendCode(phone) {
  const { status } = await verifyRequest('Verifications', { To: phone, Channel: 'sms' });
  if (status < 200 || status >= 300) throw new Error(`Text service answered ${status}`);
}

// True if `code` is the right, unexpired code for `phone`. Twilio answers
// 404 when there's no code waiting (expired, used, or too many tries).
export async function checkCode(phone, code) {
  const { status, data } = await verifyRequest('VerificationCheck', { To: phone, Code: code });
  if (status === 404) return false;
  if (status < 200 || status >= 300) throw new Error(`Text service answered ${status}`);
  return data?.status === 'approved';
}
