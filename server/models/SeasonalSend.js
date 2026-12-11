import mongoose from 'mongoose';

// One seasonal email to one rider, e.g. campaign "winterize-2026". Unique
// per user and campaign, so nobody gets the same campaign twice: the record
// is claimed before the email goes out, and removed again if sending fails
// (so a later run can retry).
const seasonalSendSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    campaign: {
      type: String,
      required: true,
      match: [/^(winterize|dewinterize)-\d{4}$/, 'Campaign must look like winterize-2026 or dewinterize-2027'],
    },
    status: { type: String, enum: ['sending', 'sent'], default: 'sending' },
    bikeCount: { type: Number, min: 0, default: 0 },
    emailId: { type: String, default: '' }, // the email service's id, for tracing
    sentAt: { type: Date, default: null },
  },
  { timestamps: true }
);

seasonalSendSchema.index({ user: 1, campaign: 1 }, { unique: true });

const SeasonalSend = mongoose.model('SeasonalSend', seasonalSendSchema);

export default SeasonalSend;
