import mongoose from 'mongoose';

// The kinds of vehicle RideReady keeps records for.
export const BIKE_TYPES = ['motorcycle', 'spyder', 'slingshot', 'trike'];

// The earliest model year accepted. Anything older is almost certainly a typo.
export const MIN_YEAR = 1900;

// A modern VIN: exactly 17 letters and digits, never I, O or Q (they look
// like 1 and 0). Vehicles from before 1981 have shorter VINs; leave vin
// empty for those.
export const VIN_PATTERN = /^[A-HJ-NPR-Z0-9]{17}$/;

// Highest odometer reading accepted. Far above any real bike: it catches
// typos like an extra zero or three.
export const ODOMETER_MAX = 1_000_000;

// Latest model year accepted: next year, because new models go on sale early.
// A function, not a constant, so a server running over New Year stays right.
export const maxYear = () => new Date().getFullYear() + 1;

// One vehicle in a rider's garage. Belongs to exactly one user.
const bikeSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      required: [true, 'Type is required'],
      enum: {
        values: BIKE_TYPES,
        message: 'Type must be motorcycle, spyder, slingshot, or trike',
      },
    },
    make: {
      type: String,
      required: [true, 'Make is required'],
      trim: true,
      maxlength: [50, 'Make must be 50 characters or fewer'],
    },
    model: {
      type: String,
      required: [true, 'Model is required'],
      trim: true,
      maxlength: [50, 'Model must be 50 characters or fewer'],
    },
    year: {
      type: Number,
      required: [true, 'Year is required'],
      min: [MIN_YEAR, `Year must be ${MIN_YEAR} or later`],
      validate: [
        {
          validator: Number.isInteger,
          message: 'Year must be a whole number, for example 2021',
        },
        {
          validator: (year) => year <= maxYear(),
          message: () => `Year must be ${maxYear()} or earlier`,
        },
      ],
    },
    // Optional name the rider uses for it, e.g. "Red Spyder".
    nickname: {
      type: String,
      trim: true,
      maxlength: [50, 'Nickname must be 50 characters or fewer'],
      default: '',
    },
    // Optional. Stored uppercase; empty means not entered.
    vin: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
      validate: {
        validator: (vin) => vin === '' || VIN_PATTERN.test(vin),
        message: 'VIN must be 17 letters and digits, without I, O or Q',
      },
    },
    // Current odometer reading, in whole miles.
    odometer: {
      type: Number,
      default: 0,
      min: [0, 'Odometer cannot be negative'],
      max: [ODOMETER_MAX, `Odometer must be ${ODOMETER_MAX.toLocaleString('en-US')} miles or less`],
      validate: {
        validator: Number.isInteger,
        message: 'Odometer must be a whole number of miles',
      },
    },
    // The rider who owns it. Every bike route only ever shows or changes the
    // logged-in user's own bikes.
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Every bike must belong to a user'],
      index: true,
    },
  },
  { timestamps: true }
);

const Bike = mongoose.model('Bike', bikeSchema);

export default Bike;
