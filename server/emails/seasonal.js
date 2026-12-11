import { findVehicle } from '../data/vehicles.js';

// The two seasonal emails: winterizing (October) and de-winterizing (March).
// One email per rider, with a checklist for each of their bikes, adapted to
// what it is: a motorcycle, a Can-Am Spyder, a Polaris Slingshot or a trike.
// Each email has an HTML version (simple tables and inline styles, which is
// what email apps handle reliably) and a plain-text version.

export const CAMPAIGNS = {
  winterize: { month: 10, label: 'winterizing' },
  dewinterize: { month: 3, label: 'de-winterizing' },
};

// "Red Rocket", or "2021 Can-Am Spyder RT" when it has no nickname.
export const bikeName = (bike) => bike.nickname || `${bike.year} ${bike.make} ${bike.model}`;
const fullName = (bike) => `${bike.year} ${bike.make} ${bike.model}`;

// "Red Rocket", "Red Rocket and Big Red", "Red Rocket, Big Red and Blue",
// "Red Rocket, Big Red and 2 more bikes".
export function joinNames(names) {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]}`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} more bikes`;
}

export function subjectFor(kind, bikes) {
  const names = joinNames(bikes.map(bikeName));
  return kind === 'winterize'
    ? `Thinking about winterizing ${names}?`
    : `Did you winterize ${names}? Here's how to de-winterize`;
}

// What we know about a bike beyond its type: its drive (chain, belt or
// shaft) and whether it's air-cooled, from the vehicle list when it's there.
function details(bike) {
  const found = findVehicle(bike.make, bike.model);
  const threeWheels = ['spyder', 'slingshot', 'trike'].includes(bike.type);
  // Spyders, Slingshots and the trikes we know all use belts.
  const drive = found?.entry.drive ?? (threeWheels ? 'belt' : null);
  const cooling = found?.entry.cooling ?? (found ? 'liquid' : null);
  return { type: bike.type, threeWheels, drive, cooling };
}

// One item: { text, link? } where link is { href, label } added after the text.
const item = (text, link) => ({ text, ...(link ? { link } : {}) });

export function winterizeChecklist(bike) {
  const d = details(bike);
  const list = [
    item('Fill the tank and add fuel stabilizer, then run the engine for 5 minutes so treated fuel reaches the whole fuel system.'),
    item('Change the oil and filter before storage: used oil holds acids that would sit in the engine all winter.'),
    item(d.type === 'spyder' || d.type === 'slingshot'
      ? 'Put the battery on a tender. Its electronics slowly drain the battery, so do this even for a short layup. Or remove the battery and store it indoors.'
      : 'Put the battery on a tender, or remove it and store it somewhere indoors and above freezing.'),
  ];

  const drive = {
    chain: 'lube the chain',
    belt: 'check the drive belt for cracks or trapped stones (belts need no lube)',
    shaft: 'check the shaft drive for leaks',
    null: 'lube the chain if it has one',
  }[d.drive];
  list.push(item(d.type === 'slingshot'
    ? `Clean and dry it; ${drive}; wax the painted surfaces and wipe down the seats and dash.`
    : `Clean and dry it; ${drive}; wax the painted surfaces.`));

  if (d.type === 'motorcycle') {
    list.push(item('Inflate the tires to spec, then use a stand, or move the bike every few weeks, so the tires don\'t flat-spot.'));
  } else {
    const tires = d.type === 'trike' ? 'all three tires (both rears too)' : 'all three tires';
    const spyderNote = d.type === 'spyder' ? ' Spyder pressures are much lower than a motorcycle\'s, so go by the label on the vehicle.' : '';
    list.push(item(`Inflate ${tires} to the pressures on the label.${spyderNote} It won't go on a motorcycle stand, so roll it a few feet every few weeks (or raise it on jack stands) to prevent flat spots.`));
  }

  list.push(item(d.type === 'slingshot'
    ? 'Plug the exhaust and air intake against mice, and cover it with a breathable, fitted cover that protects the open cockpit.'
    : 'Plug the exhaust and air intake against mice, and cover it with a breathable cover (not a plastic tarp, which traps moisture).'));

  if (d.cooling !== 'air') {
    list.push(item(d.cooling === 'liquid'
      ? 'Check the coolant/antifreeze strength with a tester so it won\'t freeze.'
      : 'If it\'s liquid-cooled, check the coolant/antifreeze strength with a tester so it won\'t freeze.'));
  }
  return list;
}

export function dewinterizeChecklist(bike, { documentsUrl }) {
  const d = details(bike);
  const tires = d.type === 'motorcycle' ? 'both tires' : d.type === 'trike' ? 'all three tires, including both rears' : 'all three tires';
  const fluids = d.cooling === 'air' ? 'oil and brake fluid levels' : 'oil, coolant and brake fluid levels';
  const lights = {
    spyder: 'Test the brakes, lights, horn and turn signals, and watch the dash at start-up: the VSS, ABS and traction-control lights should go out.',
    slingshot: 'Test the brakes, lights, horn and turn signals, and check the seat belts latch and retract.',
  }[d.type] ?? 'Test the brakes, lights, horn and turn signals.';
  const drive = {
    chain: 'Clean and lube the chain, and check its tension.',
    belt: 'Check the drive belt\'s tension and look for cracks or missing teeth.',
    shaft: 'Check the final drive (shaft) oil level.',
    null: 'If it has a chain, clean and lube it and check its tension; if it has a belt, check its tension.',
  }[d.drive];

  return [
    item('Remove the exhaust and intake plugs and the cover.'),
    item('Reinstall or charge the battery, and check its terminals are clean and tight.'),
    item(`Check the pressure, tread and sidewalls (for cracks) on ${tires}.`),
    item(`Check the ${fluids}, and look underneath for leaks.`),
    item(lights),
    item(drive),
    item('Check that the registration and insurance are current.', { href: documentsUrl, label: 'See your documents' }),
    item('Start it, let it warm up, then take a short, easy test ride. Tires are cold and roads may still have winter sand.'),
  ];
}

// ---- Rendering -------------------------------------------------------------------

const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const INTROS = {
  winterize: 'Riding season is winding down. Here\'s a checklist to put each of your bikes away properly, so it starts right up in spring.',
  dewinterize: 'Riding season is nearly here. If you put your bikes away for the winter, here\'s how to get each one road-ready again.',
};
const HEADINGS = { winterize: 'Winterizing checklist', dewinterize: 'De-winterizing checklist' };

/**
 * The whole email for one rider.
 *   kind          'winterize' | 'dewinterize'
 *   user          { displayName }
 *   bikes         the rider's bikes ({ type, make, model, year, nickname })
 *   unsubscribeUrl, documentsUrl
 * Returns { subject, html, text }.
 */
export function buildSeasonalEmail({ kind, user, bikes, unsubscribeUrl, documentsUrl }) {
  const subject = subjectFor(kind, bikes);
  const sections = bikes.map((bike) => ({
    title: bikeName(bike),
    subtitle: bike.nickname ? fullName(bike) : '',
    items: kind === 'winterize' ? winterizeChecklist(bike) : dewinterizeChecklist(bike, { documentsUrl }),
  }));
  const greeting = `Hi ${user.displayName || 'there'},`;
  const manual = 'Your owner\'s manual has the exact steps and specs for your model.';
  const why = 'You\'re getting this because you turned on seasonal emails in RideReady.';

  const text = [
    greeting,
    '',
    INTROS[kind],
    '',
    ...sections.flatMap((s) => [
      `${s.title}${s.subtitle ? ` (${s.subtitle})` : ''}`,
      '-'.repeat(Math.min(60, `${s.title}${s.subtitle ? ` (${s.subtitle})` : ''}`.length)),
      ...s.items.map((it, i) => `${i + 1}. ${it.text}${it.link ? ` ${it.link.label}: ${it.link.href}` : ''}`),
      '',
    ]),
    manual,
    '',
    '-- ',
    why,
    `Unsubscribe: ${unsubscribeUrl}`,
  ].join('\n');

  const bikeHtml = sections.map((s) => `
          <tr><td style="padding:20px 0 4px;">
            <h2 style="margin:0;font-size:18px;line-height:1.3;color:#1f2328;">${escapeHtml(s.title)}</h2>
            ${s.subtitle ? `<p style="margin:2px 0 0;font-size:14px;color:#6b7280;">${escapeHtml(s.subtitle)}</p>` : ''}
          </td></tr>
          <tr><td>
            <ol style="margin:8px 0 0;padding-left:22px;font-size:15px;line-height:1.5;color:#1f2328;">
${s.items.map((it) => `              <li style="margin:0 0 8px;">${escapeHtml(it.text)}${it.link ? ` <a href="${escapeHtml(it.link.href)}" style="color:#2f6feb;">${escapeHtml(it.link.label)}</a>` : ''}</li>`).join('\n')}
            </ol>
          </td></tr>`).join('');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f5f7;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(INTROS[kind])}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f7;">
    <tr><td align="center" style="padding:24px 12px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:10px;">
        <tr><td style="padding:24px 24px 8px;">
          <p style="margin:0 0 4px;font-size:13px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#2f6feb;">RideReady · ${HEADINGS[kind]}</p>
          <h1 style="margin:0;font-size:22px;line-height:1.3;color:#1f2328;">${escapeHtml(subject)}</h1>
        </td></tr>
        <tr><td style="padding:8px 24px 0;">
          <p style="margin:0 0 8px;font-size:15px;line-height:1.5;color:#1f2328;">${escapeHtml(greeting)}</p>
          <p style="margin:0;font-size:15px;line-height:1.5;color:#1f2328;">${escapeHtml(INTROS[kind])}</p>
        </td></tr>
        <tr><td style="padding:0 24px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${bikeHtml}
          </table>
        </td></tr>
        <tr><td style="padding:12px 24px 24px;">
          <p style="margin:0;font-size:14px;line-height:1.5;color:#6b7280;">${escapeHtml(manual)}</p>
        </td></tr>
      </table>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
        <tr><td style="padding:16px 24px;font-size:12px;line-height:1.5;color:#6b7280;text-align:center;">
          ${escapeHtml(why)}<br>
          <a href="${escapeHtml(unsubscribeUrl)}" style="color:#6b7280;">Unsubscribe from seasonal emails</a>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>
`;

  return { subject, html, text };
}
