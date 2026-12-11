import mongoose from 'mongoose';

// A message in a rider's in-app inbox, e.g. the monthly summary made by
// POST /api/jobs/monthly.
export const NOTIFICATION_TYPES = ['monthly', 'seasonal', 'reminder'];
export const NOTIFICATION_LEVELS = ['info', 'warning', 'danger'];

const notificationSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Every notification must belong to a user'],
    },
    title: {
      type: String,
      required: [true, 'Title is required'],
      trim: true,
      maxlength: [200, 'Title must be 200 characters or fewer'],
    },
    body: {
      type: String,
      required: [true, 'Body is required'],
      maxlength: [5000, 'Body must be 5000 characters or fewer'],
    },
    type: {
      type: String,
      required: [true, 'Type is required'],
      enum: { values: NOTIFICATION_TYPES, message: 'Type must be monthly, seasonal or reminder' },
    },
    level: {
      type: String,
      required: [true, 'Level is required'],
      enum: { values: NOTIFICATION_LEVELS, message: 'Level must be info, warning or danger' },
    },
    // Where tapping it goes in the app, e.g. /documents/:id.
    link: { type: String, trim: true, default: '' },
    // The same key twice for one user is refused by the index below, so a
    // job that runs twice can't send the same notification twice.
    dedupeKey: {
      type: String,
      required: [true, 'dedupeKey is required'],
      trim: true,
    },
    readAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// Unique per user. Also serves "this user's notifications, newest first".
notificationSchema.index({ user: 1, dedupeKey: 1 }, { unique: true });
notificationSchema.index({ user: 1, createdAt: -1 });

const Notification = mongoose.model('Notification', notificationSchema);

export default Notification;
