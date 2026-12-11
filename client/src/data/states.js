// US states and DC by postal code (same list as the server's data/states.js).
export const US_STATES = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado',
  CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia',
  HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky',
  LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota',
  MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire',
  NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota',
  OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island',
  SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont',
  VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
};

// "North Carolina" -> "NC" (for a weather search result), or null.
export function stateCode(name) {
  const entry = Object.entries(US_STATES).find(([, n]) => n.toLowerCase() === String(name ?? '').toLowerCase());
  return entry ? entry[0] : null;
}

// The state the landing page filters by, remembered between visits.
export const STATE_KEY = 'rideState';
export function savedState() {
  try {
    const value = localStorage.getItem(STATE_KEY);
    return value && US_STATES[value] ? value : '';
  } catch {
    return '';
  }
}
export function saveState(code) {
  try {
    if (code) localStorage.setItem(STATE_KEY, code);
    else localStorage.removeItem(STATE_KEY);
  } catch {
    // not remembered; still works for this visit
  }
}
