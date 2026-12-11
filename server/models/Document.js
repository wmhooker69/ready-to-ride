import mongoose from 'mongoose';

// A paper that runs out: registration, insurance, inspection and so on.
// services/dueItems.js warns when one expires within 30 days or has expired.
export const DOCUMENT_KINDS = ['registration', 'insurance', 'inspection', 'license', 'warranty', 'other'];

const documentSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Every document must belong to a user'],
      index: true,
    },
    // Optional: a riding license belongs to the rider, not to a bike.
    bike: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Bike',
      default: null,
      index: true,
    },
    kind: {
      type: String,
      required: [true, 'Kind is required'],
      enum: { values: DOCUMENT_KINDS, message: `Kind must be one of ${DOCUMENT_KINDS.join(', ')}` },
    },
    title: {
      type: String,
      required: [true, 'Title is required'],
      trim: true,
      maxlength: [100, 'Title must be 100 characters or fewer'],
    },
    // The last day it's valid.
    expiresOn: {
      type: Date,
      required: [true, 'Expiry date is required'],
    },
  },
  { timestamps: true }
);

const Document = mongoose.model('Document', documentSchema);

export default Document;
