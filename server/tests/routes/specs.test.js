import request from 'supertest';
import app from '../../app.js';
import { VEHICLES } from '../../data/vehicles.js';
import { SPECS_NOTE, SPEC_KEYS, specsFor } from '../../data/specs.js';

// Fixed data only: no database, no outside services.

describe('GET /api/vehicles/specs', () => {
  test('returns the spec sheet and the "check your manual" note, no login needed', async () => {
    const res = await request(app).get('/api/vehicles/specs').query({ make: 'Harley-Davidson', model: 'Street Glide Special' });
    expect(res.status).toBe(200);
    expect(res.body.vehicle).toEqual({ make: 'Harley-Davidson', model: 'Street Glide Special', type: 'motorcycle' });
    expect(res.body.note).toBe(SPECS_NOTE);
    const { specs } = res.body;
    expect(specs.oil.grade).toMatch(/20W-50/);
    expect(specs.tires).toEqual({ front: '130/60B19', rear: '180/55B18', pressures: 'Front 36 psi, rear 40 psi (cold)' });
    expect(specs.drive).toMatch(/Belt/);
    expect(specs.torque).toContainEqual(['Rear axle nut', '95–105 ft-lb']);
  });

  test('ignores capitals and spaces', async () => {
    const res = await request(app).get('/api/vehicles/specs').query({ make: ' honda', model: 'REBEL 500 ' });
    expect(res.status).toBe(200);
    expect(res.body.specs.drive).toBe('520 chain');
  });

  test('404 for a vehicle we have no specs for', async () => {
    const res = await request(app).get('/api/vehicles/specs').query({ make: 'Triumph', model: 'Bonneville' });
    expect(res.status).toBe(404);
    expect(res.body.message).toBe("We don't have specs for the Triumph Bonneville yet.");
  });

  test('400 without a make or model', async () => {
    const res = await request(app).get('/api/vehicles/specs').query({ make: 'Honda' });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Choose a model, for example &model=Gold Wing Tour');
  });
});

describe('the spec sheets', () => {
  const all = VEHICLES.flatMap(({ make, models }) => models.map(({ model }) => [make, model]));

  test('every catalogue model has one, and there are no extras', () => {
    expect(SPEC_KEYS.sort()).toEqual(all.map(([make, model]) => `${make}|${model}`).sort());
  });

  test.each(all)('%s %s has every section in the right shape', (make, model) => {
    const { specs } = specsFor(make, model);
    expect(typeof specs.oil.grade).toBe('string');
    for (const key of ['capacity', 'filter']) expect([null, 'string']).toContain(specs.oil[key] === null ? null : typeof specs.oil[key]);
    expect(Array.isArray(specs.fluids)).toBe(true);
    expect(specs.tires.front).toMatch(/\d/);
    expect(specs.tires.rear).toMatch(/\d/);
    expect(typeof specs.drive).toBe('string');
    for (const key of ['sparkPlug', 'battery']) expect(specs[key] === null || typeof specs[key] === 'string').toBe(true);
    for (const row of specs.torque) {
      expect(row).toHaveLength(2);
      expect(row[1]).toMatch(/ft-lb|N·m/);
    }
  });

  test('the drive matches the vehicle: trikes and Spyders on belts or shafts, chains say their size', () => {
    expect(specsFor('Honda', 'Gold Wing Tour').specs.drive).toMatch(/Shaft/);
    expect(specsFor('Can-Am', 'Ryker').specs.drive).toMatch(/Shaft/);
    expect(specsFor('Can-Am', 'Spyder RT').specs.drive).toMatch(/Belt/);
    expect(specsFor('Yamaha', 'Tenere 700').specs.drive).toBe('520 chain');
  });

  test('three-wheelers list two tires at the right end', () => {
    expect(specsFor('Harley-Davidson', 'Tri Glide Ultra').specs.tires.rear).toMatch(/^2 ×/);
    expect(specsFor('Can-Am', 'Spyder F3').specs.tires.front).toMatch(/^2 ×/);
    expect(specsFor('Polaris', 'Slingshot R').specs.tires.front).toMatch(/^2 ×/);
  });
});
