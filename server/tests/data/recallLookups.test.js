import { recallLookups } from '../../data/vehicles.js';

const models = (make, model) => recallLookups(make, model).map((n) => n.model);

// Checked against api.nhtsa.gov on 2026-12-30: each first name finds recalls
// that the rider's own wording does not.
test.each([
  ['Harley-Davidson', 'Road Glide Special', 'FLTRXS'],
  ['Honda', 'Gold Wing Tour', 'GL1800'],
  ['kawasaki', 'zx-6R', 'NINJA ZX-6R'],
  ['Kawasaki', 'Ninja ZX6R KRT', 'NINJA ZX-6R'],
  ['Honda', 'Rebel 500', 'CMX500'],
  ['Harley-Davidson', 'Street Glide Special', 'FLHXS'],
])('%s %s is asked for as %s first, and as typed too', (make, model, nhtsa) => {
  const asked = models(make, model);
  expect(asked[0]).toBe(nhtsa);
  expect(asked.at(-1)).toBe(model);
});

test('a longer name does not pick up a shorter one', () => {
  expect(models('Harley-Davidson', 'Road Glide Special')).not.toContain('FLTRX');
  expect(models('Harley-Davidson', 'Street Glide Special')).not.toContain('FLHX');
});

test('no repeats, and vehicles we have no other name for are sent as typed', () => {
  expect(models('Polaris', 'slingshot r')).toEqual(['Slingshot R']);
  expect(recallLookups('Triumph', 'Bonneville')).toEqual([{ make: 'Triumph', model: 'Bonneville' }]);
  expect(models('Kawasaki', 'NINJA ZX-6R')).toEqual(['NINJA ZX-6R']);
});
