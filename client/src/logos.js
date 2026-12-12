// The maker logo for a bike card, picked from the make (and, for Polaris,
// the model) the rider typed. Only makes with a logo file in
// public/images/logos get one; any other make gets none, so a card never
// shows a logo that isn't its own.
const LOGOS = {
  'harley-davidson': 'Harley-Davidson',
  'can-am': 'Can-Am',
  slingshot: 'Slingshot',
  honda: 'Honda',
  yamaha: 'Yamaha',
  ducati: 'Ducati',
  indian: 'Indian',
};

// Lower case, letters and digits only: "Harley Davidson" -> "harleydavidson".
const squash = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Other ways riders write the same maker.
const ALIASES = {
  harleydavidson: 'harley-davidson', harley: 'harley-davidson', hd: 'harley-davidson',
  canam: 'can-am', brp: 'can-am', canamspyder: 'can-am',
  slingshot: 'slingshot', polarisslingshot: 'slingshot',
  honda: 'honda',
  yamaha: 'yamaha',
  ducati: 'ducati',
  indian: 'indian', indianmotorcycle: 'indian', indianmotorcycles: 'indian',
};

// { src, name } for the bike's maker, or null when there's no logo for it.
export function logoFor(make, model) {
  const m = squash(make);
  let id = ALIASES[m] ?? null;
  // Polaris builds the Slingshot (and owns Indian): use the model to tell.
  if (m === 'polaris') {
    const mo = squash(model);
    id = mo.includes('slingshot') ? 'slingshot' : mo.includes('indian') ? 'indian' : null;
  }
  return id ? { src: `/images/logos/${id}.png`, name: LOGOS[id] } : null;
}
