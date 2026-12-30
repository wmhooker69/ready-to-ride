// The vehicles RideReady knows by name, for the make and model drop-downs,
// and a sample service history for each one.
//
// type:       which kind of vehicle it is (same values as Bike.type).
// drive:      final drive: belt, chain or shaft. The service work differs.
// cooling:    'air' for air/oil-cooled engines (no coolant to change).
// rearWheels: 1 or 2 (Harley trikes have two rear wheels; a Spyder and a
//             Slingshot have one).
// recallModel/recallMake: the name NHTSA's recall database uses, when it's
//             not the same as ours (Harley-Davidson lists its models by code,
//             e.g. FLHXS for a Street Glide Special).
//
// The sample records are examples of a typical service schedule, built from
// each maker's published intervals. They are not any real bike's history,
// and the costs are only typical dealer prices.

const HARLEY = 'HARLEY-DAVIDSON';

export const VEHICLES = [
  {
    make: 'Harley-Davidson',
    recallMake: HARLEY,
    schedule: 'harley',
    models: [
      { model: 'Street Glide Special', cooling: 'air', type: 'motorcycle', drive: 'belt', recallModel: 'FLHXS' },
      { model: 'Road Glide Limited', cooling: 'air', type: 'motorcycle', drive: 'belt', recallModel: 'FLTRK' },
      { model: 'Heritage Classic 114', cooling: 'air', type: 'motorcycle', drive: 'belt', recallModel: 'FLHCS' },
      { model: 'Sportster S', type: 'motorcycle', drive: 'belt', recallModel: 'RH1250S' },
      { model: 'Fat Boy 114', cooling: 'air', type: 'motorcycle', drive: 'belt', recallModel: 'FLFBS' },
      { model: 'Tri Glide Ultra', cooling: 'air', type: 'trike', drive: 'belt', rearWheels: 2, recallModel: 'FLHTCUTG' },
      { model: 'Freewheeler', cooling: 'air', type: 'trike', drive: 'belt', rearWheels: 2, recallModel: 'FLRT' },
      { model: 'Road Glide 3', cooling: 'air', type: 'trike', drive: 'belt', rearWheels: 2, recallModel: 'FLTRT' },
    ],
  },
  {
    make: 'Can-Am',
    schedule: 'canam',
    models: [
      { model: 'Spyder F3', type: 'spyder', drive: 'belt' },
      { model: 'Spyder F3 Limited', type: 'spyder', drive: 'belt' },
      { model: 'Spyder RT', type: 'spyder', drive: 'belt' },
      { model: 'Spyder RT Limited', type: 'spyder', drive: 'belt' },
      { model: 'Ryker', type: 'spyder', drive: 'shaft' },
    ],
  },
  {
    make: 'Polaris',
    schedule: 'slingshot',
    models: [
      { model: 'Slingshot S', type: 'slingshot', drive: 'belt' },
      { model: 'Slingshot SL', type: 'slingshot', drive: 'belt' },
      { model: 'Slingshot R', type: 'slingshot', drive: 'belt' },
      { model: 'Slingshot Signature LE', type: 'slingshot', drive: 'belt', recallModel: 'SLINGSHOT' },
    ],
  },
  {
    make: 'Honda',
    schedule: 'honda',
    models: [
      { model: 'Gold Wing Tour', type: 'motorcycle', drive: 'shaft' },
      { model: 'Rebel 500', type: 'motorcycle', drive: 'chain' },
      { model: 'Rebel 1100', type: 'motorcycle', drive: 'chain' },
      { model: 'Africa Twin', type: 'motorcycle', drive: 'chain' },
      { model: 'CBR600RR', type: 'motorcycle', drive: 'chain' },
    ],
  },
  {
    make: 'Yamaha',
    schedule: 'yamaha',
    models: [
      { model: 'MT-07', type: 'motorcycle', drive: 'chain' },
      { model: 'MT-09', type: 'motorcycle', drive: 'chain' },
      { model: 'YZF-R7', type: 'motorcycle', drive: 'chain' },
      { model: 'Tenere 700', type: 'motorcycle', drive: 'chain' },
      { model: 'Bolt R-Spec', type: 'motorcycle', drive: 'belt' },
    ],
  },
  {
    make: 'Ducati',
    schedule: 'ducati',
    models: [
      { model: 'Panigale V4', type: 'motorcycle', drive: 'chain', valveMiles: 26000 },
      { model: 'Monster', type: 'motorcycle', drive: 'chain', valveMiles: 18000 },
      { model: 'Multistrada V4', type: 'motorcycle', drive: 'chain', valveMiles: 36000 },
      { model: 'Scrambler Icon', cooling: 'air', type: 'motorcycle', drive: 'chain', valveMiles: 18000 },
      { model: 'Streetfighter V4', type: 'motorcycle', drive: 'chain', valveMiles: 26000 },
    ],
  },
];

const key = (text) => String(text ?? '').trim().toLowerCase();

// The catalogue entry for a make and model (any capitals), or null.
export function findVehicle(make, model) {
  const maker = VEHICLES.find((v) => key(v.make) === key(make));
  const entry = maker?.models.find((m) => key(m.model) === key(model));
  return entry ? { maker, entry } : null;
}

// The names to ask NHTSA's recall database for. Vehicles we don't know are
// sent exactly as the rider typed them.
export function recallNames(make, model) {
  const found = findVehicle(make, model);
  if (!found) return { make, model };
  return {
    make: found.maker.recallMake ?? found.maker.make,
    model: found.entry.recallModel ?? found.entry.model,
  };
}

// Other names NHTSA files a model under. Its search needs its own spelling,
// often a factory code: "Road Glide Special" finds nothing, "FLTRXS" finds the
// recalls. Matched on the model as the rider typed it, ignoring capitals,
// spaces and dashes. The Harley codes are the ones NHTSA gives in its own text
// for recall 18V734000. A name that finds nothing does no harm: every name is
// asked for, and the answers are put together (see routes/recalls.js).
const OTHER_NAMES = [
  { make: 'harleydavidson', exact: 'roadglide', names: ['FLTRX'] },
  { make: 'harleydavidson', exact: 'roadglidespecial', names: ['FLTRXS'] },
  { make: 'harleydavidson', exact: 'roadglideultra', names: ['FLTRU'] },
  { make: 'harleydavidson', exact: 'streetglide', names: ['FLHX'] },
  { make: 'harleydavidson', exact: 'roadking', names: ['FLHR'] },
  { make: 'harleydavidson', exact: 'roadkingspecial', names: ['FLHRXS'] },
  { make: 'harleydavidson', exact: 'electraglideultraclassic', names: ['FLHTCU'] },
  { make: 'harleydavidson', exact: 'ultralimited', names: ['FLHTK'] },
  { make: 'harleydavidson', exact: 'ultralimitedlow', names: ['FLHTKL'] },
  { make: 'harleydavidson', exact: 'cvolimited', names: ['FLHTKSE'] },
  { make: 'harleydavidson', exact: 'cvostreetglide', names: ['FLHXSE'] },
  { make: 'harleydavidson', exact: 'cvoroadglide', names: ['FLTRXSE'] },
  { make: 'honda', starts: 'goldwing', names: ['GL1800'] },
  { make: 'honda', starts: 'gl1800', names: ['GL1800'] },
  { make: 'honda', starts: 'rebel500', names: ['CMX500'] },
  { make: 'honda', starts: 'rebel1100', names: ['CMX1100'] },
  { make: 'honda', starts: 'africatwin', names: ['CRF1100L', 'CRF1000L'] },
  { make: 'kawasaki', contains: 'zx6r', names: ['NINJA ZX-6R'] },
];

const compact = (text) => String(text ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Every { make, model } to ask NHTSA for, best first, without repeats: its own
// name for the vehicle, then the name the rider sees.
export function recallLookups(make, model) {
  const best = recallNames(make, model);
  const [maker, typed] = [compact(make), compact(model)];
  const others = OTHER_NAMES
    .filter((o) => o.make === maker
      && (o.exact === typed || (o.starts && typed.startsWith(o.starts)) || (o.contains && typed.includes(o.contains))))
    .flatMap((o) => o.names);
  const seen = new Set();
  return [...others, best.model, model]
    .filter((name) => !seen.has(key(name)) && seen.add(key(name)))
    .map((name) => ({ make: best.make, model: name }));
}

// The drop-down lists: makes in order, each with its models and their type.
export function catalogue() {
  return VEHICLES.map(({ make, models }) => ({
    make,
    models: models.map(({ model, type }) => ({ model, type })),
  }));
}

// ---- Sample service histories ---------------------------------------------------

// Drive-specific work, added to services that check the drive.
const DRIVE_CHECK = {
  belt: 'Inspected drive belt and sprockets; belt tension and alignment set to spec',
  chain: 'Cleaned, lubricated and adjusted the drive chain; checked sprocket wear',
  shaft: 'Checked final drive oil level and looked for leaks at the shaft drive',
};
const DRIVE_REPLACE = {
  belt: 'Replaced drive belt (cracks found on inspection)',
  chain: 'Replaced chain and both sprockets as a set',
  shaft: 'Changed final drive (shaft) gear oil',
};

const rearTires = (m) => (m.rearWheels === 2 ? 'both rear tires' : 'rear tire');

// Each schedule lists services in the order they happen:
//   [date, odometer, service, work items, cost in dollars, who did it]
// `m` is the model entry, so the work can mention its drive and wheels.
const SCHEDULES = {
  harley: (m) => [
    ['2023-04-15', 1000, '1,000-mile first service', [
      'Changed engine oil (Screamin\' Eagle SYN3 20W-50) and filter',
      'Changed primary chaincase and transmission fluid',
      DRIVE_CHECK[m.drive],
      'Checked brake fluid, clutch and throttle cables; torqued key fasteners',
    ], 389.95, 'Harley-Davidson dealer'],
    ['2023-08-02', 5000, '5,000-mile service', [
      'Changed engine oil and filter',
      'Inspected tires, brake pads and lights',
      'Lubricated clutch and brake lever pivots',
    ], 249.95, 'Harley-Davidson dealer'],
    ['2024-04-20', 10000, '10,000-mile service', [
      'Changed engine oil and filter, primary and transmission fluid',
      'Cleaned air filter element; inspected spark plugs',
      DRIVE_CHECK[m.drive],
    ], 449.95, 'Harley-Davidson dealer'],
    ['2024-07-11', 12400, `Replaced ${rearTires(m)}`, [
      m.rearWheels === 2
        ? 'Mounted and balanced two new 205/65R15 rear tires'
        : 'Mounted and balanced a new rear tire (Dunlop American Elite)',
      'Checked wheel bearings and rear brake pads',
    ], m.rearWheels === 2 ? 812.0 : 386.0, 'Harley-Davidson dealer'],
    ['2024-10-05', 15000, '15,000-mile service', [
      'Changed engine oil and filter',
      'Flushed brake fluid (DOT 4) front and rear',
      'Checked battery and charging system',
    ], 389.95, 'Harley-Davidson dealer'],
    ['2025-05-17', 20000, '20,000-mile major service', [
      'Changed engine oil and filter, primary and transmission fluid',
      'Replaced spark plugs and air filter',
      m.drive === 'belt' ? DRIVE_CHECK.belt : DRIVE_REPLACE[m.drive],
      'Inspected steering head bearings and suspension',
    ], 689.95, 'Harley-Davidson dealer'],
  ],

  canam: (m) => [
    ['2023-05-06', 600, 'First inspection (600 mi / 1,000 km)', [
      'Changed engine oil (XPS 5W-40 synthetic) and filter',
      DRIVE_CHECK[m.drive],
      'Checked VSS/ABS warning lights and coolant level',
      'Torqued front suspension and wheel fasteners',
    ], 299.99, 'Can-Am dealer'],
    ['2024-03-23', 9300, 'Annual / 9,300-mile maintenance', [
      'Changed engine oil and filter',
      'Inspected front tires for even wear; checked alignment',
      'Inspected brake pads (three-wheel linked brakes)',
      'Updated vehicle software',
    ], 429.99, 'Can-Am dealer'],
    ['2024-08-30', 13800, 'Replaced front tires', [
      'Mounted two new front tires (Kenda Kanine) and set pressures',
      'Checked front-end alignment after tire change',
    ], 534.0, 'Can-Am dealer'],
    ['2025-03-29', 18600, '18,600-mile maintenance', [
      'Changed engine oil and filter',
      'Replaced spark plugs and air filter',
      'Flushed brake fluid (DOT 4)',
      m.drive === 'shaft' ? DRIVE_REPLACE.shaft : DRIVE_CHECK[m.drive],
    ], 689.99, 'Can-Am dealer'],
    ['2025-09-13', 22100, 'Battery replaced', [
      'Replaced 12 V battery (slow cranking)',
      'Tested charging voltage at idle and 3,000 rpm',
    ], 219.95, 'Can-Am dealer'],
  ],

  slingshot: () => [
    ['2023-05-20', 500, 'First service (500 mi)', [
      'Changed engine oil (Polaris PS-4 5W-30) and filter',
      DRIVE_CHECK.belt,
      'Checked coolant, brake fluid and tire pressures',
      'Torqued suspension and wheel nuts',
    ], 289.99, 'Polaris Slingshot dealer'],
    ['2023-10-14', 5000, '5,000-mile service', [
      'Changed engine oil and filter',
      'Inspected front tires, brake pads and rotors',
      'Checked belt tension (rear drive belt)',
    ], 249.99, 'Polaris Slingshot dealer'],
    ['2024-06-08', 10000, '10,000-mile service', [
      'Changed engine oil and filter',
      'Replaced engine air filter',
      'Checked ride-command software and recalls',
    ], 349.99, 'Polaris Slingshot dealer'],
    ['2024-08-17', 11900, 'Replaced rear tire', [
      'Mounted and balanced new rear tire (Kenda KR21, 255/35R20)',
      'Inspected swing arm and rear shock',
    ], 362.0, 'Independent tire shop'],
    ['2025-04-26', 15000, '15,000-mile service', [
      'Changed engine oil and filter',
      'Flushed brake fluid (DOT 3)',
      'Inspected drive belt for cracks and stone damage',
    ], 399.99, 'Polaris Slingshot dealer'],
    ['2025-10-04', 20000, '20,000-mile major service', [
      'Changed engine oil and filter, replaced spark plugs',
      'Replaced coolant',
      DRIVE_REPLACE.belt,
    ], 1149.99, 'Polaris Slingshot dealer'],
  ],

  honda: (m) => [
    ['2023-04-29', 600, 'Initial service (600 mi)', [
      'Changed engine oil (Pro Honda GN4 10W-30) and filter',
      DRIVE_CHECK[m.drive],
      'Checked idle speed, cables and brake fluid',
    ], 219.95, 'Honda Powersports dealer'],
    ['2024-02-17', 8000, '8,000-mile service', [
      'Changed engine oil and filter',
      'Inspected brake pads, tires and lights',
      DRIVE_CHECK[m.drive],
    ], 239.95, 'Honda Powersports dealer'],
    ['2024-09-21', 13200, 'Replaced front and rear tires', [
      'Mounted and balanced new tires front and rear (Bridgestone)',
      'Checked wheel bearings',
    ], 548.0, 'Independent tire shop'],
    ['2024-11-09', 16000, '16,000-mile service', [
      'Changed engine oil and filter',
      'Replaced spark plugs; checked valve clearance',
      'Replaced air filter',
      'Flushed brake fluid (DOT 4)',
    ], 789.95, 'Honda Powersports dealer'],
    ['2025-08-16', 24000, '24,000-mile service', [
      'Changed engine oil and filter',
      'Replaced coolant',
      m.drive === 'shaft' ? DRIVE_REPLACE.shaft : DRIVE_CHECK[m.drive],
    ], 359.95, 'Honda Powersports dealer'],
  ],

  yamaha: (m) => [
    ['2023-05-13', 600, 'Initial service (600 mi)', [
      'Changed engine oil (Yamalube 10W-40) and filter',
      DRIVE_CHECK[m.drive],
      'Checked fasteners, cables and brake fluid',
    ], 199.95, 'Yamaha dealer'],
    ['2023-09-09', 4000, '4,000-mile service', [
      'Changed engine oil',
      'Inspected tires and brake pads',
      DRIVE_CHECK[m.drive],
    ], 149.95, 'Yamaha dealer'],
    ['2024-04-06', 8000, '8,000-mile service', [
      'Changed engine oil and filter',
      'Replaced spark plugs',
      'Cleaned air filter; flushed brake fluid (DOT 4)',
    ], 389.95, 'Yamaha dealer'],
    ['2024-07-27', 10600, m.drive === 'chain' ? 'Replaced chain and sprockets' : 'Replaced rear tire', [
      m.drive === 'chain' ? DRIVE_REPLACE.chain : 'Mounted and balanced new rear tire',
      'Checked rear wheel bearings',
    ], m.drive === 'chain' ? 329.0 : 279.0, 'Independent shop'],
    ['2024-10-19', 12000, '12,000-mile service', [
      'Changed engine oil',
      'Replaced air filter',
      'Lubricated swingarm pivot and linkage',
    ], 219.95, 'Yamaha dealer'],
    ['2025-06-14', 16000, '16,000-mile service', [
      'Changed engine oil and filter',
      'Replaced coolant',
      'Checked steering head bearings',
    ], 299.95, 'Yamaha dealer'],
  ],

  ducati: (m) => [
    ['2023-04-22', 600, 'Running-in service (600 mi / 1,000 km)', [
      'Changed engine oil (Shell Advance 15W-50) and filter',
      'Cleaned oil sump mesh filter',
      DRIVE_CHECK.chain,
      'Read the bike\'s error memory with the Ducati diagnosis tool',
    ], 349.0, 'Ducati dealer'],
    ['2024-03-16', 9000, 'Oil service (9,000 mi / 15,000 km)', [
      'Changed engine oil and filter',
      'Checked brake and clutch fluid levels',
      'Updated software; checked lights and horn',
    ], 449.0, 'Ducati dealer'],
    ['2024-06-29', 11300, 'Replaced front and rear tires', [
      'Mounted Pirelli Diablo Rosso IV front and rear',
      'Checked chain tension after the wheel was refitted',
    ], 612.0, 'Ducati dealer'],
    ['2025-03-15', 18000, m.valveMiles <= 18000 ? 'Desmo service (18,000 mi / 30,000 km)' : 'Oil service (18,000 mi / 30,000 km)', [
      'Changed engine oil and filter',
      ...(m.valveMiles <= 18000
        ? ['Checked and adjusted desmodromic valve clearances', 'Replaced timing belts']
        : [`Valve clearance check not due until ${m.valveMiles.toLocaleString('en-US')} mi`]),
      'Replaced spark plugs and air filter',
      'Flushed brake and clutch fluid',
    ], m.valveMiles <= 18000 ? 1395.0 : 689.0, 'Ducati dealer'],
    ['2025-09-27', 21500, 'Replaced chain and sprockets', [
      DRIVE_REPLACE.chain,
      'Inspected rear cush drive',
    ], 389.0, 'Ducati dealer'],
  ],
};

// The sample service history for a make and model, newest first, or null
// for a vehicle not in the catalogue.
export function sampleRecords(make, model) {
  const found = findVehicle(make, model);
  if (!found) return null;
  const { maker, entry } = found;

  const records = SCHEDULES[maker.schedule](entry).map(([date, odometer, service, work, cost, shop], i) => ({
    id: `${key(maker.make)}-${key(entry.model)}-${i + 1}`.replace(/[^a-z0-9]+/g, '-'),
    date,
    odometer,
    service,
    work,
    cost,
    shop,
  }));

  return {
    vehicle: { make: maker.make, model: entry.model, type: entry.type },
    records: records.reverse(),
  };
}

// ---- Services a rider can log -------------------------------------------------

// The services offered on the "Log a service" form, suited to the vehicle:
// chain, belt or shaft work to match its drive, "tires" when it has two at
// that end, no coolant for air-cooled engines, and Harley's primary and
// transmission fluids. Unlisted vehicles get everything. Riders can always
// type their own as well.
export function serviceOptions(make, model) {
  const found = findVehicle(make, model);
  const entry = found?.entry;
  const maker = found?.maker.make;
  const twoFront = entry && ['spyder', 'slingshot'].includes(entry.type);
  const twoRear = entry?.rearWheels === 2;

  const drive = {
    chain: ['Chain cleaned and lubricated', 'Chain and sprockets replaced'],
    belt: ['Drive belt inspected', 'Drive belt replaced'],
    shaft: ['Final drive oil changed'],
  };

  return [
    'Oil and filter change',
    ...(maker === 'Harley-Davidson' ? ['Primary and transmission fluid changed'] : []),
    twoFront ? 'Front tires replaced' : 'Front tire replaced',
    twoRear ? 'Rear tires replaced' : 'Rear tire replaced',
    'Brake pads replaced',
    'Brake fluid flush',
    ...(entry ? drive[entry.drive] : [...drive.chain, ...drive.belt, ...drive.shaft]),
    'Spark plugs replaced',
    'Air filter replaced',
    'Battery replaced',
    ...(entry?.cooling === 'air' ? [] : ['Coolant replaced']),
    'Valve clearance check',
    'Scheduled dealer service',
    'Safety inspection',
  ];
}
