// Quick-reference specs for each vehicle in the catalogue (data/vehicles.js):
// what to ask for at the parts counter.
//
// These are typical values for recent model years, for reference only. They
// change between years and markets, so riders are always told to confirm in
// their owner's or service manual, and torque values in particular are only
// listed where we're confident of them. A null field means "not listed": the
// app says so instead of guessing.
//
// Shape of one spec sheet:
//   oil:      { grade, capacity, filter }
//   fluids:   other fluids, e.g. primary and transmission on a Harley
//   tires:    { front, rear, pressures }
//   drive:    chain size, or belt / shaft
//   sparkPlug, battery: text or null
//   torque:   [[part, value]], may be empty

import { findVehicle } from './vehicles.js';

// ---- Shared by several models (same engine or platform) -------------------------

const M8_ENGINE = {
  oil: {
    grade: 'H-D Screamin\' Eagle SYN3 20W-50 full synthetic',
    capacity: '5.0 qt (4.7 L) with filter',
    filter: 'H-D 62700296 (black) or 62700297 (chrome)',
  },
  fluids: [
    'Primary chaincase: H-D Formula+, about 1 qt',
    'Transmission: H-D SYN3 20W-50, about 1 qt',
  ],
  drive: 'Belt final drive: no chain to buy',
  sparkPlug: 'H-D 32300042. Milwaukee-Eight has 4: two per cylinder',
};

const HARLEY_TORQUE = [
  ['Oil drain plug', '14–21 ft-lb'],
  ['Spark plugs', '12–18 ft-lb'],
];

const HARLEY_TOURING = {
  ...M8_ENGINE,
  battery: 'H-D AGM 66000207 (YTX20HL-BS size)',
  torque: [...HARLEY_TORQUE, ['Front axle nut', '60–65 ft-lb'], ['Rear axle nut', '95–105 ft-lb']],
};

const HARLEY_TRIKE = {
  ...M8_ENGINE,
  battery: 'H-D AGM 66000207 (YTX20HL-BS size)',
  torque: [...HARLEY_TORQUE, ['Front axle nut', '60–65 ft-lb']],
};

const HARLEY_SOFTAIL = {
  ...M8_ENGINE,
  battery: null,
  torque: HARLEY_TORQUE,
};

const ROTAX_1330 = {
  oil: {
    grade: 'BRP XPS 4-stroke 5W-40 synthetic blend',
    capacity: '4.5 L (4.8 qt) with filter',
    filter: 'BRP 420956744',
  },
  fluids: ['Coolant: BRP XPS premixed extended-life'],
  tires: {
    front: '2 × 165/55R15',
    rear: '225/50R15',
    pressures: 'Front 15 psi, rear 28 psi (cold)',
  },
  drive: 'Belt final drive: no chain to buy',
  sparkPlug: null,
  battery: 'YTX24HL-BS size',
  torque: [],
};

const SLINGSHOT = {
  oil: {
    grade: 'Polaris PS-4 5W-30 full synthetic',
    capacity: null,
    filter: null,
  },
  fluids: ['Coolant: Polaris extended-life 50/50'],
  drive: 'Belt final drive to the rear wheel: no chain to buy',
  sparkPlug: null,
  battery: null,
  torque: [],
};

const HONDA_OIL = { grade: 'Pro Honda GN4 10W-30', capacity: null, filter: null };
const YAMAHA_OIL = { grade: 'Yamalube 10W-40', capacity: null, filter: null };
const DUCATI_OIL = { grade: 'Shell Advance 4T Ultra 15W-50', capacity: null, filter: null };
const SPORT_TIRES = { front: '120/70ZR17', rear: '180/55ZR17' };

// ---- One sheet per model --------------------------------------------------------
// Keyed "Make|Model", exactly as in data/vehicles.js.

const SPECS = {
  'Harley-Davidson|Street Glide Special': {
    ...HARLEY_TOURING,
    tires: { front: '130/60B19', rear: '180/55B18', pressures: 'Front 36 psi, rear 40 psi (cold)' },
  },
  'Harley-Davidson|Road Glide Limited': {
    ...HARLEY_TOURING,
    tires: { front: '130/60B19', rear: '180/55B18', pressures: 'Front 36 psi, rear 40 psi (cold)' },
  },
  'Harley-Davidson|Heritage Classic 114': {
    ...HARLEY_SOFTAIL,
    tires: { front: '130/90B16', rear: '150/80B16', pressures: 'Front 36 psi, rear 40 psi (cold)' },
  },
  'Harley-Davidson|Fat Boy 114': {
    ...HARLEY_SOFTAIL,
    tires: { front: '160/60R18', rear: '240/40R18', pressures: 'Front 36 psi, rear 40 psi (cold)' },
  },
  'Harley-Davidson|Sportster S': {
    oil: { grade: 'H-D Screamin\' Eagle SYN3 20W-50 full synthetic', capacity: null, filter: null },
    fluids: [],
    tires: { front: '160/70TR17', rear: '180/70R16', pressures: 'Front 36 psi, rear 40 psi (cold)' },
    drive: 'Belt final drive: no chain to buy',
    sparkPlug: null,
    battery: null,
    torque: [['Oil drain plug', '14–21 ft-lb']],
  },
  'Harley-Davidson|Tri Glide Ultra': {
    ...HARLEY_TRIKE,
    tires: { front: '130/70R18', rear: '2 × 205/65R15', pressures: 'Front 36 psi, rear 26 psi (cold)' },
  },
  'Harley-Davidson|Freewheeler': {
    ...HARLEY_TRIKE,
    tires: { front: '120/70R19', rear: '2 × 205/65R15', pressures: 'Front 36 psi, rear 26 psi (cold)' },
  },
  'Harley-Davidson|Road Glide 3': {
    ...HARLEY_TRIKE,
    tires: { front: '130/60R19', rear: '2 × 205/65R15', pressures: 'Front 36 psi, rear 26 psi (cold)' },
  },

  'Can-Am|Spyder F3': ROTAX_1330,
  'Can-Am|Spyder F3 Limited': ROTAX_1330,
  'Can-Am|Spyder RT': ROTAX_1330,
  'Can-Am|Spyder RT Limited': ROTAX_1330,
  'Can-Am|Ryker': {
    oil: { grade: 'BRP XPS 4-stroke 5W-40 synthetic blend', capacity: null, filter: null },
    fluids: ['Final drive (shaft): BRP XPS gear oil'],
    tires: { front: '2 × 145/60R16', rear: '205/55R15', pressures: null },
    drive: 'Shaft final drive: no chain or belt',
    sparkPlug: null,
    battery: null,
    torque: [],
  },

  'Polaris|Slingshot S': {
    ...SLINGSHOT,
    tires: { front: '2 × 205/55R17', rear: '255/40R18', pressures: null },
  },
  'Polaris|Slingshot SL': {
    ...SLINGSHOT,
    tires: { front: '2 × 225/45R18', rear: '255/35R20', pressures: null },
  },
  'Polaris|Slingshot R': {
    ...SLINGSHOT,
    tires: { front: '2 × 225/45R18', rear: '255/35R20', pressures: null },
  },
  'Polaris|Slingshot Signature LE': {
    ...SLINGSHOT,
    tires: { front: '2 × 225/45R18', rear: '255/35R20', pressures: null },
  },

  'Honda|Gold Wing Tour': {
    oil: HONDA_OIL,
    fluids: ['Final drive (shaft): Honda hypoid gear oil'],
    tires: { front: '130/70R18', rear: '200/55R16', pressures: 'Front 36 psi, rear 41 psi (cold)' },
    drive: 'Shaft final drive: no chain or belt',
    sparkPlug: null,
    battery: null,
    torque: [],
  },
  'Honda|Rebel 500': {
    oil: HONDA_OIL,
    fluids: [],
    tires: { front: '130/90-16', rear: '150/80-16', pressures: null },
    drive: '520 chain',
    sparkPlug: 'NGK CPR8EA-9',
    battery: null,
    torque: [],
  },
  'Honda|Rebel 1100': {
    oil: HONDA_OIL,
    fluids: [],
    tires: { front: '130/70B18', rear: '180/65B16', pressures: null },
    drive: '525 chain',
    sparkPlug: null,
    battery: null,
    torque: [],
  },
  'Honda|Africa Twin': {
    oil: HONDA_OIL,
    fluids: [],
    tires: { front: '90/90-21', rear: '150/70R18', pressures: null },
    drive: '525 chain',
    sparkPlug: null,
    battery: null,
    torque: [],
  },
  'Honda|CBR600RR': {
    oil: HONDA_OIL,
    fluids: [],
    tires: { front: '120/70ZR17', rear: '180/55ZR17', pressures: null },
    drive: '525 chain',
    sparkPlug: 'NGK IMR9C-9HES',
    battery: null,
    torque: [],
  },

  'Yamaha|MT-07': {
    oil: YAMAHA_OIL,
    fluids: [],
    tires: { ...SPORT_TIRES, pressures: null },
    drive: '525 chain',
    sparkPlug: 'NGK LMAR8A-9',
    battery: null,
    torque: [],
  },
  'Yamaha|MT-09': {
    oil: YAMAHA_OIL,
    fluids: [],
    tires: { ...SPORT_TIRES, pressures: null },
    drive: '525 chain',
    sparkPlug: null,
    battery: null,
    torque: [],
  },
  'Yamaha|YZF-R7': {
    oil: YAMAHA_OIL,
    fluids: [],
    tires: { ...SPORT_TIRES, pressures: null },
    drive: '525 chain',
    sparkPlug: 'NGK LMAR8A-9',
    battery: null,
    torque: [],
  },
  'Yamaha|Tenere 700': {
    oil: YAMAHA_OIL,
    fluids: [],
    tires: { front: '90/90-21', rear: '150/70R18', pressures: null },
    drive: '520 chain',
    sparkPlug: 'NGK LMAR8A-9',
    battery: null,
    torque: [],
  },
  'Yamaha|Bolt R-Spec': {
    oil: YAMAHA_OIL,
    fluids: [],
    tires: { front: '100/90-19', rear: '150/80B16', pressures: null },
    drive: 'Belt final drive: no chain to buy',
    sparkPlug: null,
    battery: null,
    torque: [],
  },

  'Ducati|Panigale V4': {
    oil: DUCATI_OIL,
    fluids: [],
    tires: { front: '120/70ZR17', rear: '200/60ZR17', pressures: null },
    drive: '525 chain',
    sparkPlug: null,
    battery: null,
    torque: [],
  },
  'Ducati|Monster': {
    oil: DUCATI_OIL,
    fluids: [],
    tires: { ...SPORT_TIRES, pressures: null },
    drive: '525 chain',
    sparkPlug: null,
    battery: null,
    torque: [],
  },
  'Ducati|Multistrada V4': {
    oil: DUCATI_OIL,
    fluids: [],
    tires: { front: '120/70ZR19', rear: '170/60ZR17', pressures: null },
    drive: '525 chain',
    sparkPlug: null,
    battery: null,
    torque: [],
  },
  'Ducati|Scrambler Icon': {
    oil: DUCATI_OIL,
    fluids: [],
    tires: { front: '110/80R18', rear: '180/55R17', pressures: null },
    drive: '520 chain',
    sparkPlug: null,
    battery: null,
    torque: [],
  },
  'Ducati|Streetfighter V4': {
    oil: DUCATI_OIL,
    fluids: [],
    tires: { front: '120/70ZR17', rear: '200/60ZR17', pressures: null },
    drive: '525 chain',
    sparkPlug: null,
    battery: null,
    torque: [],
  },
};

export const SPECS_NOTE =
  "Typical values for recent model years. Always confirm in your owner's or service manual, " +
  'especially torque values, and check the tire pressure label on your vehicle.';

// The spec sheet for a make and model (any capitals), or null.
export function specsFor(make, model) {
  const found = findVehicle(make, model);
  if (!found) return null;
  const sheet = SPECS[`${found.maker.make}|${found.entry.model}`];
  if (!sheet) return null;
  return {
    vehicle: { make: found.maker.make, model: found.entry.model, type: found.entry.type },
    specs: sheet,
    note: SPECS_NOTE,
  };
}

// For tests: every key, to check each catalogue model has a sheet.
export const SPEC_KEYS = Object.keys(SPECS);
