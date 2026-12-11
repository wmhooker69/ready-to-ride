import Notification from '../models/Notification.js';

// Placeholder reminders every rider gets in the bell, once per account (the
// first time the bell loads). The dedupe key makes a second add a no-op, so
// marking them read keeps them read. Replace or add to these later.
export const STARTER_NOTES = [
  {
    dedupeKey: 'starter-tires',
    title: 'Check tires',
    body: 'Check tire pressure (cold, before riding) against the number on your bike\'s label or manual, and look for worn tread, cracks or nails.',
    link: '/maintenance',
  },
  {
    dedupeKey: 'starter-battery',
    title: 'Check battery',
    body: 'Check the battery: clean, tight terminals, and a slow or weak start means test or charge it. Use a battery tender if the bike sits for weeks.',
    link: '/maintenance',
  },
];

export async function ensureStarterNotes(userId) {
  try {
    await Notification.bulkWrite(
      STARTER_NOTES.map((note) => ({
        updateOne: {
          filter: { user: userId, dedupeKey: note.dedupeKey },
          update: { $setOnInsert: { ...note, user: userId, type: 'reminder', level: 'info' } },
          upsert: true,
        },
      })),
      { ordered: false }
    );
  } catch (error) {
    // Two bell loads at once can race on the unique index: the other one won.
    if (error?.code !== 11000 && !error?.writeErrors?.every?.((e) => e.code === 11000)) throw error;
  }
}
