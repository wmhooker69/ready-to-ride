import mongoose from 'mongoose';
import { US_STATES } from '../data/states.js';
import { eventEndsAt } from '../utils/eventTime.js';

// A local event a rider posted for others: a bike night, group ride,
// anniversary party or anything else. Shown on the landing page's Local
// Events box. Anyone can read them; only the poster (or an admin) can
// delete one.
//
// Once its date and start time pass (see utils/eventTime.js) it drops off the
// list at once, and MongoDB deletes it within about a minute (the TTL index
// on endsAt). Nothing else has to run for that to happen.
export const EVENT_KINDS = ['bike-night', 'group-ride', 'anniversary', 'other'];

const eventSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, maxlength: 100 },
    kind: { type: String, enum: EVENT_KINDS, required: true },
    date: { type: Date, required: true }, // the day, at midnight UTC
    time: { type: String, default: '', match: [/^$|^([01]\d|2[0-3]):[0-5]\d$/, 'Time must look like 18:30'] },
    venue: { type: String, required: true, trim: true, maxlength: 120 },
    city: { type: String, required: true, trim: true, maxlength: 80 },
    state: { type: String, required: true, enum: Object.keys(US_STATES) },
    link: { type: String, default: '', maxlength: 300 },
    // When it's over: worked out from date, time and state on every save,
    // never sent by riders and never shown.
    endsAt: { type: Date },
  },
  { timestamps: true }
);

eventSchema.pre('validate', function setEndsAt() {
  if (this.date && this.state) this.endsAt = eventEndsAt(this);
});

// TTL: MongoDB itself deletes each event when endsAt passes (its cleanup
// runs about once a minute).
eventSchema.index({ endsAt: 1 }, { expireAfterSeconds: 0 });
eventSchema.index({ state: 1, date: 1 });
eventSchema.index({ date: 1 });
eventSchema.index({ owner: 1, date: 1 });

const Event = mongoose.model('Event', eventSchema);

// Events saved before endsAt existed have none, so the TTL index and the
// lists would skip them. Fills it in; safe to run at every start. Returns
// how many were updated.
export async function backfillEventEnds() {
  const missing = await Event.find({ endsAt: { $exists: false } });
  for (const event of missing) await event.save();
  return missing.length;
}

export default Event;
