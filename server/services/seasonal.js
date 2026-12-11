import Bike from '../models/Bike.js';
import Notification from '../models/Notification.js';
import SeasonalSend from '../models/SeasonalSend.js';
import User from '../models/User.js';
import { buildSeasonalEmail } from '../emails/seasonal.js';
import { isEmailConfigured, sendEmail } from './mailer.js';
import { unsubscribeUrl } from './unsubscribe.js';

// Seasonal emails, run by POST /api/jobs/monthly:
//   October 1  winterize-<year>    "Thinking about winterizing <bikes>?"
//   March 1    dewinterize-<year>  "Did you winterize <bikes>? Here's how to de-winterize"
// One email per rider who turned seasonal emails on and has at least one
// bike, listing all their bikes. Each send is recorded in SeasonalSend
// (unique per user and campaign) so nobody gets a campaign twice, and an
// in-app notification goes with it.

// The campaign for a run date (UTC), or null on any other day.
export function campaignFor(now) {
  const month = now.getUTCMonth() + 1;
  if (now.getUTCDate() !== 1) return null;
  if (month === 10) return { kind: 'winterize', campaign: `winterize-${now.getUTCFullYear()}` };
  if (month === 3) return { kind: 'dewinterize', campaign: `dewinterize-${now.getUTCFullYear()}` };
  return null;
}

// Riders who opted in and have bikes, each with their bikes (oldest added first).
async function recipients() {
  const users = await User.find({ seasonalEmails: true }).select('_id email displayName').lean();
  if (users.length === 0) return [];
  const bikes = await Bike.find({ owner: { $in: users.map((u) => u._id) } }).sort({ createdAt: 1 }).lean();
  const byOwner = new Map();
  for (const bike of bikes) {
    const key = String(bike.owner);
    if (!byOwner.has(key)) byOwner.set(key, []);
    byOwner.get(key).push(bike);
  }
  return users.filter((u) => byOwner.has(String(u._id))).map((u) => ({ user: u, bikes: byOwner.get(String(u._id)) }));
}

/**
 * Runs the seasonal campaign for `now`, if there is one. Returns counts only:
 *   null on a day with no campaign
 *   dry run:  { campaign, dryRun: true, wouldEmail, alreadySent, emailConfigured }
 *   real run: { campaign, emailed, alreadySent, failed, emailConfigured }
 * A real run with email not configured sends nothing and records nothing,
 * so the campaign can still go out once it's set up.
 */
export async function runSeasonal({ now = new Date(), dryRun = false, apiBase, clientBase }) {
  const found = campaignFor(now);
  if (!found) return null;
  const { kind, campaign } = found;
  const emailConfigured = isEmailConfigured();

  const list = await recipients();
  const sent = new Set(
    (await SeasonalSend.find({ campaign, user: { $in: list.map((r) => r.user._id) } }).select('user').lean())
      .map((s) => String(s.user)),
  );
  const pending = list.filter((r) => !sent.has(String(r.user._id)));

  if (dryRun) {
    return { campaign, dryRun: true, wouldEmail: pending.length, alreadySent: sent.size, emailConfigured };
  }
  if (!emailConfigured) {
    console.error(`Seasonal campaign ${campaign} not sent: email is not configured.`);
    return { campaign, emailed: 0, alreadySent: sent.size, failed: 0, emailConfigured };
  }

  const documentsUrl = `${clientBase.replace(/\/+$/, '')}/documents`;
  let emailed = 0;
  let failed = 0;
  // Why sends failed, counted, e.g. { "Email service answered 403": 1 },
  // so the job's reply can say what went wrong without naming anyone.
  const reasons = {};
  const noteFailure = (error) => {
    failed += 1;
    const reason = safeReason(error);
    reasons[reason] = (reasons[reason] ?? 0) + 1;
    console.error('Seasonal email failed for one user:', reason);
  };
  let alreadySent = sent.size;

  for (const { user, bikes } of pending) {
    // Claim the send first: if another run got here first, the unique index
    // stops this one, and nobody gets two emails.
    let claim;
    try {
      claim = await SeasonalSend.create({ user: user._id, campaign, bikeCount: bikes.length });
    } catch (error) {
      if (error?.code === 11000) { alreadySent += 1; continue; }
      noteFailure(error);
      continue;
    }

    try {
      const link = unsubscribeUrl(apiBase, user._id);
      const email = buildSeasonalEmail({ kind, user, bikes, unsubscribeUrl: link, documentsUrl });
      const emailId = await sendEmail({
        to: user.email,
        subject: email.subject,
        html: email.html,
        text: email.text,
        // One-click unsubscribe in mail apps that support it (RFC 8058).
        headers: { 'List-Unsubscribe': `<${link}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      });
      await SeasonalSend.updateOne({ _id: claim._id }, { status: 'sent', emailId, sentAt: new Date() });
      emailed += 1;

      // The same checklist in the app. dedupeKey is the campaign, so a
      // second run can't add it twice.
      await Notification.updateOne(
        { user: user._id, dedupeKey: campaign },
        {
          $setOnInsert: {
            user: user._id,
            dedupeKey: campaign,
            title: email.subject.slice(0, 200),
            body: email.text.split('\n-- \n')[0].slice(0, 5000),
            type: 'seasonal',
            level: 'info',
            link: kind === 'dewinterize' ? '/documents' : '/maintenance',
            readAt: null,
          },
        },
        { upsert: true },
      ).catch((error) => console.error('Seasonal notification failed for one user:', error.message));
    } catch (error) {
      // Not sent: give the claim back so a later run can try again.
      await SeasonalSend.deleteOne({ _id: claim._id }).catch(() => {});
      noteFailure(error);
    }
  }

  return { campaign, emailed, alreadySent, failed, emailConfigured, ...(failed > 0 ? { reasons } : {}) };
}

// Only messages we wrote ourselves pass through (they never hold an address
// or a name); anything else becomes a generic reason.
function safeReason(error) {
  const message = String(error?.message ?? '');
  if (/^Email service answered \d{3}$/.test(message)) return message;
  if (/^Email service did not answer within \d+ seconds$/.test(message)) return message;
  if (/^Email is not configured/.test(message)) return 'Email is not configured';
  if (error?.name === 'TypeError' && /fetch failed/i.test(message)) return 'Could not reach the email service';
  return 'Unexpected error (see the server log)';
}
