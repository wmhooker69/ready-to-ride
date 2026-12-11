import mongoose from 'mongoose';

// One completed service on a rider's bike: what was done, when, at what
// mileage, and optionally the cost, shop and notes. The rider's own
// maintenance records, as opposed to the sample schedules in data/vehicles.js.
export const SERVICES_MAX = 20;
export const SERVICE_NAME_MAX = 100;
export const COST_MAX = 100_000;

const serviceRecordSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Every service record must belong to a user'],
      index: true,
    },
    bike: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Bike',
      required: [true, 'Every service record must be for a bike'],
    },
    // What was done, e.g. ["Oil and filter change", "Brake fluid flush"].
    services: {
      type: [{ type: String, trim: true, maxlength: SERVICE_NAME_MAX }],
      validate: {
        validator: (list) => list.length >= 1 && list.length <= SERVICES_MAX,
        message: `Choose between 1 and ${SERVICES_MAX} services`,
      },
    },
    date: { type: Date, required: [true, 'Date is required'] },
    odometer: {
      type: Number,
      required: [true, 'Odometer is required'],
      min: [0, 'Odometer cannot be negative'],
      validate: { validator: Number.isInteger, message: 'Odometer must be a whole number of miles' },
    },
    // Dollars; null when not entered.
    cost: { type: Number, min: 0, max: COST_MAX, default: null },
    shop: { type: String, trim: true, maxlength: 100, default: '' },
    notes: { type: String, trim: true, maxlength: 1000, default: '' },
  },
  { timestamps: true }
);

// "This bike's records, newest first".
serviceRecordSchema.index({ bike: 1, date: -1, odometer: -1 });

const ServiceRecord = mongoose.model('ServiceRecord', serviceRecordSchema);

export default ServiceRecord;
