import mongoose from 'mongoose';

// A recurring maintenance job on one bike, e.g. "Oil change every 5,000 miles
// or 12 months". Due at whichever comes first:
//   lastDoneOdometer + intervalMiles   (compared with the bike's odometer)
//   lastDoneDate + intervalMonths
// services/dueItems.js works out what's due.
//
// Not the old Task model (routes/tasks.js), which is a plain to-do list.
const wholeNumber = (label) => ({
  validator: Number.isInteger,
  message: `${label} must be a whole number`,
});

const maintenanceTaskSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Every maintenance task must belong to a user'],
      index: true,
    },
    bike: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Bike',
      required: [true, 'Every maintenance task must be for a bike'],
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Title is required'],
      trim: true,
      maxlength: [100, 'Title must be 100 characters or fewer'],
    },
    intervalMiles: {
      type: Number,
      required: [true, 'Interval in miles is required'],
      min: [1, 'Interval in miles must be at least 1'],
      validate: wholeNumber('Interval in miles'),
    },
    intervalMonths: {
      type: Number,
      required: [true, 'Interval in months is required'],
      min: [1, 'Interval in months must be at least 1'],
      max: [120, 'Interval in months must be 120 or fewer'],
      validate: wholeNumber('Interval in months'),
    },
    lastDoneOdometer: {
      type: Number,
      required: [true, 'Odometer when last done is required'],
      min: [0, 'Odometer when last done cannot be negative'],
      validate: wholeNumber('Odometer when last done'),
    },
    lastDoneDate: {
      type: Date,
      required: [true, 'Date when last done is required'],
    },
  },
  { timestamps: true }
);

const MaintenanceTask = mongoose.model('MaintenanceTask', maintenanceTaskSchema);

export default MaintenanceTask;
