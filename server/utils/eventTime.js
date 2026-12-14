// When a local event is over, so it can leave the list (and the database).
//
// Riders type the date and start time in the event's own local time, so the
// moment is worked out in the time zone of the event's state. States split
// across two zones use the zone most of their people live in (Texas and
// Tennessee: Central; Florida, Kentucky, Indiana and Michigan: Eastern;
// Idaho: Mountain; Oregon: Pacific; the Dakotas, Nebraska and Kansas:
// Central). Arizona and Hawaii don't change their clocks; Intl knows that.
import { isoDay } from './dates.js';

export const STATE_TIME_ZONES = {
  AL: 'America/Chicago', AK: 'America/Anchorage', AZ: 'America/Phoenix', AR: 'America/Chicago',
  CA: 'America/Los_Angeles', CO: 'America/Denver', CT: 'America/New_York', DE: 'America/New_York',
  DC: 'America/New_York', FL: 'America/New_York', GA: 'America/New_York', HI: 'Pacific/Honolulu',
  ID: 'America/Boise', IL: 'America/Chicago', IN: 'America/Indiana/Indianapolis', IA: 'America/Chicago',
  KS: 'America/Chicago', KY: 'America/New_York', LA: 'America/Chicago', ME: 'America/New_York',
  MD: 'America/New_York', MA: 'America/New_York', MI: 'America/Detroit', MN: 'America/Chicago',
  MS: 'America/Chicago', MO: 'America/Chicago', MT: 'America/Denver', NE: 'America/Chicago',
  NV: 'America/Los_Angeles', NH: 'America/New_York', NJ: 'America/New_York', NM: 'America/Denver',
  NY: 'America/New_York', NC: 'America/New_York', ND: 'America/Chicago', OH: 'America/New_York',
  OK: 'America/Chicago', OR: 'America/Los_Angeles', PA: 'America/New_York', RI: 'America/New_York',
  SC: 'America/New_York', SD: 'America/Chicago', TN: 'America/Chicago', TX: 'America/Chicago',
  UT: 'America/Denver', VT: 'America/New_York', VA: 'America/New_York', WA: 'America/Los_Angeles',
  WV: 'America/New_York', WI: 'America/Chicago', WY: 'America/Denver',
};

// How far the zone's clock is ahead of UTC at this instant, in ms.
function offsetAt(ms, timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).formatToParts(ms).map((p) => [p.type, p.value])
  );
  const wall = Date.UTC(+parts.year, parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return wall - Math.floor(ms / 1000) * 1000;
}

// "2027-01-09" + "18:30" on the clocks in timeZone -> that instant as a Date.
// Checked twice so a date across a clock change lands on the right offset.
export function localTimeToUtc(day, hhmm, timeZone) {
  const [y, m, d] = day.split('-').map(Number);
  const [h, min] = hhmm.split(':').map(Number);
  const wall = Date.UTC(y, m - 1, d, h, min);
  const first = wall - offsetAt(wall, timeZone);
  return new Date(wall - offsetAt(first, timeZone));
}

// The moment an event leaves the list: its start time, in its state's time
// zone. New events must have one; older ones posted without a time last
// until the end of their day (midnight local).
// `date` is the day at midnight UTC, as the Event model stores it.
export function eventEndsAt({ date, time, state }) {
  const timeZone = STATE_TIME_ZONES[state] ?? 'America/New_York';
  if (time) return localTimeToUtc(isoDay(date), time, timeZone);
  return localTimeToUtc(isoDay(new Date(new Date(date).getTime() + 864e5)), '00:00', timeZone);
}
