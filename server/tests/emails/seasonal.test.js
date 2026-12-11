import { buildSeasonalEmail, dewinterizeChecklist, joinNames, subjectFor, winterizeChecklist } from '../../emails/seasonal.js';

// Templates only: no database, nothing sent.
const spyder = { type: 'spyder', make: 'Can-Am', model: 'Spyder RT', year: 2021, nickname: 'Red Rocket' };
const trike = { type: 'trike', make: 'Harley-Davidson', model: 'Tri Glide Ultra', year: 2023, nickname: '' };
const sling = { type: 'slingshot', make: 'Polaris', model: 'Slingshot R', year: 2022, nickname: 'Sling' };
const mt07 = { type: 'motorcycle', make: 'Yamaha', model: 'MT-07', year: 2022, nickname: '' };
const unknown = { type: 'motorcycle', make: 'Triumph', model: 'Bonneville', year: 2020, nickname: '' };
const words = (list) => list.map((i) => i.text).join(' ');
const links = { unsubscribeUrl: 'https://api.example.com/api/email/unsubscribe?u=1&t=x', documentsUrl: 'https://app.example.com/documents' };

describe('subjects and names', () => {
  test('nickname, or year make model', () => {
    expect(subjectFor('winterize', [spyder])).toBe('Thinking about winterizing Red Rocket?');
    expect(subjectFor('winterize', [trike])).toBe('Thinking about winterizing 2023 Harley-Davidson Tri Glide Ultra?');
    expect(subjectFor('dewinterize', [spyder, sling])).toBe("Did you winterize Red Rocket and Sling? Here's how to de-winterize");
  });

  test('joinNames', () => {
    expect(joinNames(['A', 'B', 'C'])).toBe('A, B and C');
    expect(joinNames(['A', 'B', 'C', 'D', 'E'])).toBe('A, B and 3 more bikes');
  });
});

describe('winterizing, adapted by type', () => {
  test('motorcycle with a chain: lube the chain, use a stand, coolant', () => {
    const w = words(winterizeChecklist(mt07));
    expect(w).toMatch(/lube the chain/);
    expect(w).toMatch(/use a stand/);
    expect(w).toMatch(/coolant\/antifreeze/);
    expect(w).toMatch(/fuel stabilizer/);
  });

  test('Spyder: belt, lower tire pressures, no stand, battery tender for electronics', () => {
    const w = words(winterizeChecklist(spyder));
    expect(w).toMatch(/drive belt/);
    expect(w).not.toMatch(/lube the chain/);
    expect(w).toMatch(/all three tires/);
    expect(w).toMatch(/Spyder pressures are much lower/);
    expect(w).toMatch(/won't go on a motorcycle stand/);
    expect(w).toMatch(/electronics slowly drain/);
  });

  test('Slingshot: cockpit, seats and dash', () => {
    const w = words(winterizeChecklist(sling));
    expect(w).toMatch(/seats and dash/);
    expect(w).toMatch(/open cockpit/);
  });

  test('air-cooled Harley trike: both rears, no coolant step', () => {
    const w = words(winterizeChecklist(trike));
    expect(w).toMatch(/both rears/);
    expect(w).not.toMatch(/coolant/);
  });

  test('a bike we do not know: hedged', () => {
    const w = words(winterizeChecklist(unknown));
    expect(w).toMatch(/lube the chain if it has one/);
    expect(w).toMatch(/If it's liquid-cooled/);
  });
});

describe('de-winterizing, adapted by type', () => {
  test('every type gets the Documents link and the test ride', () => {
    for (const bike of [spyder, trike, sling, mt07, unknown]) {
      const list = dewinterizeChecklist(bike, links);
      expect(list.find((i) => i.link)?.link).toEqual({ href: links.documentsUrl, label: 'See your documents' });
      expect(words(list)).toMatch(/short, easy test ride/);
    }
  });

  test('Spyder warning lights; Slingshot seat belts; trike both rears; chain for MT-07', () => {
    expect(words(dewinterizeChecklist(spyder, links))).toMatch(/VSS, ABS and traction-control/);
    expect(words(dewinterizeChecklist(sling, links))).toMatch(/seat belts/);
    expect(words(dewinterizeChecklist(trike, links))).toMatch(/including both rears/);
    expect(words(dewinterizeChecklist(trike, links))).not.toMatch(/coolant/);
    expect(words(dewinterizeChecklist(mt07, links))).toMatch(/lube the chain, and check its tension/);
  });
});

describe('the whole email', () => {
  const email = buildSeasonalEmail({ kind: 'winterize', user: { displayName: 'Ann' }, bikes: [spyder, trike], ...links });

  test('one email lists every bike', () => {
    expect(email.subject).toBe('Thinking about winterizing Red Rocket and 2023 Harley-Davidson Tri Glide Ultra?');
    expect(email.html).toContain('Red Rocket');
    expect(email.html).toContain('2021 Can-Am Spyder RT'); // the nickname's full name under it
    expect(email.text).toMatch(/^Hi Ann,/);
    expect(email.text).toContain('Red Rocket (2021 Can-Am Spyder RT)');
    expect(email.text).toContain('2023 Harley-Davidson Tri Glide Ultra');
  });

  test('unsubscribe link in both versions', () => {
    expect(email.html).toContain('href="https://api.example.com/api/email/unsubscribe?u=1&amp;t=x"');
    expect(email.text).toContain(`Unsubscribe: ${links.unsubscribeUrl}`);
  });

  test("a rider's text can't inject HTML", () => {
    const evil = buildSeasonalEmail({ kind: 'dewinterize', user: { displayName: '<b>x</b>' }, bikes: [{ ...mt07, nickname: '<script>alert(1)</script>' }], ...links });
    expect(evil.html).not.toContain('<script>');
    expect(evil.html).toContain('&lt;script&gt;');
    expect(evil.html).not.toContain('<b>x</b>');
  });

  test('de-winterize HTML links to Documents', () => {
    const d = buildSeasonalEmail({ kind: 'dewinterize', user: { displayName: 'Ann' }, bikes: [spyder], ...links });
    expect(d.html).toContain('<a href="https://app.example.com/documents"');
    expect(d.text).toContain('See your documents: https://app.example.com/documents');
  });
});
