// Sends email through Resend's HTTP API (https://resend.com), with plain
// fetch, so there's no extra package. Needs two settings in the environment:
//   RESEND_API_KEY  the API key
//   EMAIL_FROM      the sender, e.g. "RideReady <reminders@your-domain.com>"
//                   (the domain must be verified in Resend)
// Without them, isEmailConfigured() is false and nothing is sent.

export const RESEND_URL = 'https://api.resend.com/emails';
const TIMEOUT_MS = 10_000;

export const isEmailConfigured = () => Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

/**
 * Sends one email. Resolves to the email service's id; throws an Error with
 * a short reason if it couldn't be sent.
 */
export async function sendEmail({ to, subject, html, text, headers = {} }) {
  if (!isEmailConfigured()) throw new Error('Email is not configured (RESEND_API_KEY and EMAIL_FROM)');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(RESEND_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, html, text, headers }),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      // Resend's own reason, for the server log only (it can name the address).
      console.error(`Email service answered ${res.status}: ${data?.name ?? ''} ${data?.message ?? ''}`.trim());
      throw new Error(`Email service answered ${res.status}`);
    }
    return data?.id ?? '';
  } catch (error) {
    if (error.name === 'AbortError') throw new Error(`Email service did not answer within ${TIMEOUT_MS / 1000} seconds`);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
