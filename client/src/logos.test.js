import { describe, expect, it } from 'vitest';
import { logoFor } from './logos.js';

describe('logoFor', () => {
  it('finds each listed maker, any capitals or spacing', () => {
    expect(logoFor('Harley-Davidson', 'Road Glide 3')).toEqual({ src: '/images/logos/harley-davidson.png', name: 'Harley-Davidson' });
    expect(logoFor('harley davidson').src).toBe('/images/logos/harley-davidson.png');
    expect(logoFor('Harley').src).toBe('/images/logos/harley-davidson.png');
    expect(logoFor('Can-Am', 'Spyder RT').src).toBe('/images/logos/can-am.png');
    expect(logoFor('canam').src).toBe('/images/logos/can-am.png');
    expect(logoFor(' HONDA ').src).toBe('/images/logos/honda.png');
    expect(logoFor('Yamaha').src).toBe('/images/logos/yamaha.png');
    expect(logoFor('Ducati').src).toBe('/images/logos/ducati.png');
    expect(logoFor('Indian').src).toBe('/images/logos/indian.png');
    expect(logoFor('Slingshot').src).toBe('/images/logos/slingshot.png');
  });

  it('uses the model for Polaris', () => {
    expect(logoFor('Polaris', 'Slingshot SL').src).toBe('/images/logos/slingshot.png');
    expect(logoFor('Polaris', 'Indian Chieftain').src).toBe('/images/logos/indian.png');
    expect(logoFor('Polaris', 'RZR')).toBeNull();
  });

  it('gives no logo for a maker without one', () => {
    expect(logoFor('Triumph', 'Bonneville')).toBeNull();
    expect(logoFor('BMW', 'R 1250 GS')).toBeNull();
    expect(logoFor('', '')).toBeNull();
    expect(logoFor(undefined)).toBeNull();
  });
});
