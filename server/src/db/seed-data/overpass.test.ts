import { buildOverpassQuery, categorize, formatAddress, toSeedPlace } from './overpass';

describe('categorize', () => {
  it.each([
    ['cafe', 'cafe'],
    ['restaurant', 'restaurant'],
    ['fast_food', 'restaurant'],
    ['bar', 'bar'],
    ['pub', 'bar'],
  ])('maps amenity %s to %s', (amenity, expected) => {
    expect(categorize({ amenity })).toBe(expected);
  });

  it.each([
    ['attraction', 'attraction'],
    ['museum', 'attraction'],
    ['viewpoint', 'attraction'],
  ])('maps tourism %s to %s', (tourism, expected) => {
    expect(categorize({ tourism })).toBe(expected);
  });

  it('maps supermarkets', () => {
    expect(categorize({ shop: 'supermarket' })).toBe('supermarket');
  });

  it('returns null for unrelated tags', () => {
    expect(categorize({ amenity: 'parking' })).toBeNull();
  });
});

describe('formatAddress', () => {
  it('prefers addr:full', () => {
    expect(formatAddress({ 'addr:full': '1 Main St', 'addr:city': 'Rotterdam' })).toBe('1 Main St');
  });

  it('joins available address parts', () => {
    expect(
      formatAddress({ 'addr:street': 'Coolsingel', 'addr:housenumber': '1', 'addr:city': 'Rotterdam' }),
    ).toBe('Coolsingel 1 Rotterdam');
  });

  it('returns null when no address tags exist', () => {
    expect(formatAddress({})).toBeNull();
  });
});

describe('buildOverpassQuery', () => {
  const query = buildOverpassQuery(51.9494, 4.1052);

  it('searches a 3 km radius with a 25 s timeout', () => {
    expect(query).toContain('[timeout:25]');
    expect(query).toContain('node(around:3000,51.9494,4.1052)');
  });

  it('includes the tags still sourced from Overpass', () => {
    expect(query).toContain('amenity"~"^(bar|pub)$"');
    expect(query).toContain('tourism"~"^(attraction|museum|viewpoint)$"');
    expect(query).toContain('shop"="supermarket"');
  });

  it('leaves restaurants and cafes to the LatLng API', () => {
    expect(query).not.toContain('cafe');
    expect(query).not.toContain('restaurant');
    expect(query).not.toContain('fast_food');
  });
});

describe('toSeedPlace', () => {
  it('converts a named node into a place', () => {
    expect(
      toSeedPlace({
        type: 'node',
        id: 123,
        lat: 51.9,
        lon: 4.1,
        tags: { name: 'Cafe Central', amenity: 'cafe', opening_hours: 'Mo-Fr 08:00-18:00' },
      }),
    ).toEqual({
      osmId: '123',
      name: 'Cafe Central',
      category: 'cafe',
      lat: 51.9,
      lng: 4.1,
      address: null,
      openingHours: 'Mo-Fr 08:00-18:00',
    });
  });

  it('skips unnamed nodes', () => {
    expect(toSeedPlace({ type: 'node', id: 1, lat: 1, lon: 2, tags: { amenity: 'cafe' } })).toBeNull();
  });

  it('skips nodes without a supported category', () => {
    expect(
      toSeedPlace({ type: 'node', id: 1, lat: 1, lon: 2, tags: { name: 'Car Park', amenity: 'parking' } }),
    ).toBeNull();
  });

  it('skips non-node elements', () => {
    expect(
      toSeedPlace({ type: 'way', id: 1, lat: 1, lon: 2, tags: { name: 'Museum', tourism: 'museum' } }),
    ).toBeNull();
  });
});
