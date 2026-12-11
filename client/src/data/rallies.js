// Motorcycle rallies for the landing page. Every date was checked on the
// rally's own site or an official tourism page on December 11, 2026 (the
// source is the link). "usual" marks a rally whose next dates aren't
// announced yet; `sortDate` is only for ordering it. Update this list when
// dates are announced, and drop past years.
export const RALLIES_CHECKED = 'December 11, 2026';

export const RALLIES = [
  { name: 'Daytona Bike Week', city: 'Daytona Beach', state: 'FL', start: '2027-03-05', end: '2027-03-14', scope: 'National', url: 'https://www.daytonabeach.com/bike-week/' },
  { name: 'Leesburg Bikefest', city: 'Leesburg', state: 'FL', start: '2027-04-23', end: '2027-04-25', scope: 'Regional', url: 'https://leesburgbikefest.com' },
  { name: 'Thunder Beach Spring Rally', city: 'Panama City Beach', state: 'FL', start: '2027-04-28', end: '2027-05-02', scope: 'Regional', url: 'https://thunderbeachproductions.com' },
  { name: 'Myrtle Beach Bike Week (Spring Rally)', city: 'Myrtle Beach', state: 'SC', usual: 'Dates not announced yet; usually early to mid May', sortDate: '2027-05-08', end: '2027-05-20', scope: 'National', url: 'https://myrtlebeachbikeweek.com' },
  { name: 'Heart of Texas H.O.G. Rally', city: 'Dallas/Fort Worth', state: 'TX', start: '2027-05-13', end: '2027-05-15', scope: 'H.O.G.', url: 'https://www.harley-davidson.com/us/en/content/hog/rallies.html' },
  { name: 'Americade', city: 'Lake George', state: 'NY', start: '2027-06-02', end: '2027-06-05', scope: 'National', url: 'https://www.americade.com' },
  { name: 'Chrome Revolution H.O.G. Rally', city: 'Williamsburg', state: 'VA', start: '2027-06-02', end: '2027-06-05', scope: 'H.O.G.', url: 'https://www.harley-davidson.com/us/en/content/hog/rallies.html' },
  { name: 'Laconia Motorcycle Week', city: 'Laconia', state: 'NH', start: '2027-06-12', end: '2027-06-20', scope: 'National', url: 'https://laconiamcweek.com' },
  { name: 'Great Southern H.O.G. Rally', city: 'Cookeville', state: 'TN', start: '2027-07-07', end: '2027-07-10', scope: 'H.O.G.', url: 'https://www.harley-davidson.com/us/en/content/hog/rallies.html' },
  { name: 'Sturgis Motorcycle Rally', city: 'Sturgis', state: 'SD', start: '2027-08-06', end: '2027-08-15', scope: 'National', url: 'https://www.travelsouthdakota.com/event-detail/sturgis-motorcycle-rally' },
  { name: 'Bikes, Blues & BBQ', city: 'Rogers', state: 'AR', start: '2027-09-29', end: '2027-10-02', scope: 'National', url: 'https://bikesbluesandbbq.org' },
  { name: 'Biketoberfest', city: 'Daytona Beach', state: 'FL', start: '2027-10-14', end: '2027-10-17', scope: 'National', url: 'https://www.daytonabeach.com/biketoberfest/' },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const parts = (iso) => iso.split('-').map(Number);

// "Mar 5–14, 2027", "Apr 28 – May 2, 2027", "Dec 30, 2027 – Jan 2, 2028"
export function dateRange(start, end) {
  const [y1, m1, d1] = parts(start);
  const [y2, m2, d2] = parts(end);
  if (start === end) return `${MONTHS[m1 - 1]} ${d1}, ${y1}`;
  if (y1 !== y2) return `${MONTHS[m1 - 1]} ${d1}, ${y1} – ${MONTHS[m2 - 1]} ${d2}, ${y2}`;
  if (m1 !== m2) return `${MONTHS[m1 - 1]} ${d1} – ${MONTHS[m2 - 1]} ${d2}, ${y1}`;
  return `${MONTHS[m1 - 1]} ${d1}–${d2}, ${y1}`;
}

// Rallies that haven't ended by `today` (YYYY-MM-DD), soonest first; the
// rider's own state first among equals isn't done here: see the box.
export function upcomingRallies(today, list = RALLIES) {
  return list
    .filter((r) => r.end >= today)
    .sort((a, b) => (a.start ?? a.sortDate).localeCompare(b.start ?? b.sortDate));
}
