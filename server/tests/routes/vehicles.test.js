import request from 'supertest';
import app from '../../app.js';
import { VEHICLES, findVehicle, recallNames, sampleRecords } from '../../data/vehicles.js';

// These routes read fixed data only: no database, no outside services.

describe('GET /api/vehicles', () => {
  test('lists every make with its models and types, no login needed', async () => {
    const res = await request(app).get('/api/vehicles');
    expect(res.status).toBe(200);
    const makes = res.body.makes.map((m) => m.make);
    expect(makes).toEqual(['Harley-Davidson', 'Can-Am', 'Polaris', 'Honda', 'Yamaha', 'Ducati']);

    const harley = res.body.makes[0];
    expect(harley.models).toContainEqual({ model: 'Tri Glide Ultra', type: 'trike' });
    expect(harley.models).toContainEqual({ model: 'Street Glide Special', type: 'motorcycle' });
    expect(res.body.makes[1].models.every((m) => m.type === 'spyder')).toBe(true);
    expect(res.body.makes[2].models.every((m) => m.type === 'slingshot')).toBe(true);
  });

  test('does not send internal fields such as NHTSA names', async () => {
    const res = await request(app).get('/api/vehicles');
    for (const { models } of res.body.makes) {
      for (const m of models) expect(Object.keys(m).sort()).toEqual(['model', 'type']);
    }
  });
});

describe('GET /api/vehicles/maintenance', () => {
  test('returns the sample history for a model, newest first', async () => {
    const res = await request(app)
      .get('/api/vehicles/maintenance')
      .query({ make: 'Can-Am', model: 'Spyder RT' });
    expect(res.status).toBe(200);
    expect(res.body.sample).toBe(true);
    expect(res.body.vehicle).toEqual({ make: 'Can-Am', model: 'Spyder RT', type: 'spyder' });
    expect(res.body.records.length).toBeGreaterThanOrEqual(4);

    const dates = res.body.records.map((r) => r.date);
    expect(dates).toEqual([...dates].sort().reverse());
    const record = res.body.records[0];
    expect(Object.keys(record).sort()).toEqual(['cost', 'date', 'id', 'odometer', 'service', 'shop', 'work']);
  });

  test('ignores capitals and extra spaces', async () => {
    const res = await request(app)
      .get('/api/vehicles/maintenance')
      .query({ make: '  harley-davidson ', model: 'TRI GLIDE ULTRA' });
    expect(res.status).toBe(200);
    expect(res.body.vehicle.model).toBe('Tri Glide Ultra');
  });

  test('a trike gets work on both rear tires; a solo bike on one', () => {
    const trike = sampleRecords('Harley-Davidson', 'Tri Glide Ultra').records.map((r) => r.service);
    const solo = sampleRecords('Harley-Davidson', 'Street Glide Special').records.map((r) => r.service);
    expect(trike).toContain('Replaced both rear tires');
    expect(solo).toContain('Replaced rear tire');
  });

  test('work matches the drive: chain, belt or shaft', () => {
    const work = (make, model) => sampleRecords(make, model).records.flatMap((r) => r.work).join(' ');
    expect(work('Honda', 'Gold Wing Tour')).toMatch(/shaft/);
    expect(work('Honda', 'Gold Wing Tour')).not.toMatch(/chain/i);
    expect(work('Yamaha', 'MT-07')).toMatch(/chain/);
    expect(work('Yamaha', 'Bolt R-Spec')).toMatch(/belt/);
  });

  test('Ducati desmo service only where it is due at 18,000 miles', () => {
    const services = (model) => sampleRecords('Ducati', model).records.map((r) => r.service).join(' ');
    expect(services('Monster')).toMatch(/Desmo service/);
    expect(services('Panigale V4')).not.toMatch(/Desmo service/);
  });

  test('every catalogue model has a sample history with unique ids', () => {
    const ids = new Set();
    for (const { make, models } of VEHICLES) {
      for (const { model } of models) {
        const history = sampleRecords(make, model);
        expect(history.records.length).toBeGreaterThanOrEqual(4);
        for (const r of history.records) {
          expect(ids.has(r.id)).toBe(false);
          ids.add(r.id);
          expect(r.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
          expect(r.cost).toBeGreaterThan(0);
          expect(r.work.every((w) => typeof w === 'string' && w.length > 0)).toBe(true);
        }
        // Odometer only goes up over time.
        const miles = history.records.map((r) => r.odometer).reverse();
        expect(miles).toEqual([...miles].sort((a, b) => a - b));
      }
    }
  });

  test('404 with a plain message for a vehicle we have no records for', async () => {
    const res = await request(app)
      .get('/api/vehicles/maintenance')
      .query({ make: 'Honda', model: 'Civic' });
    expect(res.status).toBe(404);
    expect(res.body.message).toBe("We don't have sample service records for the Honda Civic.");
  });

  test.each([
    [{ model: 'MT-07' }, 'Choose a make, for example ?make=Honda'],
    [{ make: 'Yamaha' }, 'Choose a model, for example &model=Gold Wing Tour'],
    [{ make: '   ', model: 'MT-07' }, 'Choose a make, for example ?make=Honda'],
  ])('400 when make or model is missing: %j', async (params, message) => {
    const res = await request(app).get('/api/vehicles/maintenance').query(params);
    expect(res.status).toBe(400);
    expect(res.body.message).toBe(message);
  });
});

describe('recall names', () => {
  test('Harley-Davidson models are asked for by their NHTSA code', () => {
    expect(recallNames('Harley-Davidson', 'Street Glide Special')).toEqual({ make: 'HARLEY-DAVIDSON', model: 'FLHXS' });
  });

  test('vehicles outside the catalogue are sent as typed', () => {
    expect(recallNames('Triumph', 'Bonneville')).toEqual({ make: 'Triumph', model: 'Bonneville' });
    expect(findVehicle('Triumph', 'Bonneville')).toBeNull();
  });
});
