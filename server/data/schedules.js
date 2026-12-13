import { findVehicle } from './vehicles.js';

// Recommended maintenance intervals per maker, used by
//   GET  /api/vehicles/schedule?make=&model=        (look it up)
//   POST /api/bikes/:bikeId/tasks/apply-schedule    (turn it into tasks)
//
// Each job is [title, every how many miles, or every how many months].
// Titles match the "Log a service" choices (data/vehicles.js serviceOptions),
// so logging that service marks the task done (markMatchingTasksDone in routes/serviceRecords.js).
//
// These are typical intervals from each maker's published schedule for recent
// model years. Owner's manuals differ by model and year: check yours, and
// correct the numbers here if they don't match. Riders can edit any task
// after applying the schedule.
const MAKER_JOBS = {
  harley: [
    ['Oil and filter change', 5000, 12],
    ['Primary and transmission fluid changed', 10000, 24],
    ['Brake fluid flush', 20000, 24],
    ['Air filter replaced', 10000, 24],
    ['Spark plugs replaced', 30000, 48],
  ],
  canam: [
    ['Oil and filter change', 9300, 12],
    ['Brake fluid flush', 18600, 24],
    ['Air filter replaced', 18600, 24],
    ['Spark plugs replaced', 18600, 36],
    ['Coolant replaced', 37200, 60],
  ],
  slingshot: [
    ['Oil and filter change', 5000, 12],
    ['Brake fluid flush', 20000, 24],
    ['Air filter replaced', 15000, 24],
    ['Spark plugs replaced', 30000, 48],
    ['Coolant replaced', 50000, 60],
  ],
  honda: [
    ['Oil and filter change', 8000, 12],
    ['Brake fluid flush', 16000, 24],
    ['Air filter replaced', 16000, 24],
    ['Spark plugs replaced', 16000, 48],
    ['Valve clearance check', 16000, 48],
    ['Coolant replaced', 24000, 36],
  ],
  yamaha: [
    ['Oil and filter change', 4000, 12],
    ['Brake fluid flush', 16000, 24],
    ['Air filter replaced', 16000, 24],
    ['Spark plugs replaced', 8000, 24],
    ['Valve clearance check', 26600, 48],
    ['Coolant replaced', 24000, 36],
  ],
  ducati: [
    ['Oil and filter change', 9000, 12],
    ['Brake fluid flush', 18000, 24],
    ['Air filter replaced', 18000, 24],
    ['Spark plugs replaced', 18000, 48],
    ['Valve clearance check', 18000, 48],
    ['Coolant replaced', 18000, 24],
  ],
};

// The drive needs its own job, whatever the maker.
const DRIVE_JOB = {
  chain: ['Chain cleaned and lubricated', 600, 1],
  belt: ['Drive belt inspected', 5000, 12],
  shaft: ['Final drive oil changed', 24000, 24],
};

export const SCHEDULE_NOTE =
  "Typical intervals from the maker's published schedule. Check your owner's manual: " +
  'intervals differ by model and year, and you can edit any task.';

/**
 * The recommended schedule for a make and model (any capitals), or null for
 * a vehicle not in the catalogue:
 *   { vehicle: { make, model, type }, tasks: [{ title, intervalMiles, intervalMonths }], note }
 * Air-cooled engines get no coolant job; the drive job matches chain, belt or shaft.
 */
export function recommendedSchedule(make, model) {
  const found = findVehicle(make, model);
  if (!found) return null;
  const { maker, entry } = found;

  const jobs = (MAKER_JOBS[maker.schedule] ?? [])
    .filter(([title]) => !(title === 'Coolant replaced' && entry.cooling === 'air'))
    // Some models carry their own valve interval (Ducati: 18,000 mi Desmo on the
    // Monster and Scrambler, 26,000 mi on the V4s, 36,000 mi on the Multistrada V4).
    .map(([title, miles, months]) =>
      (title === 'Valve clearance check' && entry.valveMiles ? [title, entry.valveMiles, months] : [title, miles, months]));
  if (DRIVE_JOB[entry.drive]) jobs.push(DRIVE_JOB[entry.drive]);

  return {
    vehicle: { make: maker.make, model: entry.model, type: entry.type },
    tasks: jobs.map(([title, intervalMiles, intervalMonths]) => ({ title, intervalMiles, intervalMonths })),
    note: SCHEDULE_NOTE,
  };
}
