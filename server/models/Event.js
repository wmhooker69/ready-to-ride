import mongoose from 'mongoose';
import { US_STATES } from '../data/states.js';

// A local event a rider posted for others: a bike night, group ride,
// anniversary party or anything else. Shown on the landing page's Local
// Events box. Anyone can read them; only the poster (or an admin) can
// delete one.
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
  },
  { timestamps: true }
);

eventSchema.index({ state: 1, date: 1 });
eventSchema.index({ date: 1 });
eventSchema.index({ owner: 1, date: 1 });

const Event = mongoose.model('Event', eventSchema);

export default Event;
