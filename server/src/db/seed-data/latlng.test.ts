import { buildLatLngUrl, fetchLatLngPlaces, toSeedPlaces } from './latlng';

describe('buildLatLngUrl', () => {
  it('searches a 3 km radius and at most 100 places', () => {
    const url = buildLatLngUrl(51.9494, 4.1052, 'restaurant');

    expect(url).toContain('https://api.latlng.work/v1/places/nearby?');
    expect(url).toContain('lat=51.9494');
    expect(url).toContain('lon=4.1052');
    expect(url).toContain('radius=3000');
    expect(url).toContain('category=restaurant');
    expect(url).toContain('limit=100');
  });
});

describe('toSeedPlaces', () => {
  it('converts restaurants and cafes into seed places', () => {
    expect(
      toSeedPlaces({
        places: [
          {
            id: '123',
            name: ' Cafe Central ',
            category: 'cafe',
            lat: 51.9,
            lon: 4.1,
            locality: 'Rotterdam',
          },
        ],
      }),
    ).toEqual([
      {
        osmId: '123',
        name: 'Cafe Central',
        category: 'cafe',
        lat: 51.9,
        lng: 4.1,
        address: null,
        openingHours: null,
      },
    ]);
  });

  it('skips unsupported categories, unnamed places and invalid coordinates', () => {
    expect(
      toSeedPlaces({
        places: [
          { id: '1', name: 'Hotel', category: 'hotel', lat: 1, lon: 2 },
          { id: '2', name: ' ', category: 'restaurant', lat: 1, lon: 2 },
          { id: '3', name: 'No coords', category: 'restaurant', lat: Number.NaN, lon: 2 },
        ],
      }),
    ).toEqual([]);
  });
});

describe('fetchLatLngPlaces', () => {
  it('sends the key and returns parsed places', async () => {
    const fetchFn = jest.fn(async () => ({
      ok: true,
      json: async () => ({
        places: [{ id: '9', name: 'Dock Cafe', category: 'cafe', lat: 51.9, lon: 4.1 }],
      }),
    })) as unknown as typeof fetch;

    const places = await fetchLatLngPlaces(51.9494, 4.1052, 'cafe', 'secret-key', fetchFn);

    expect(fetchFn).toHaveBeenCalledWith(
      expect.stringContaining('category=cafe'),
      { headers: { 'X-Api-Key': 'secret-key' } },
    );
    expect(places).toHaveLength(1);
    expect(places[0].name).toBe('Dock Cafe');
  });

  it('throws when LatLng responds with an error', async () => {
    const fetchFn = jest.fn(async () => ({ ok: false, status: 429 })) as unknown as typeof fetch;

    await expect(fetchLatLngPlaces(51.9494, 4.1052, 'restaurant', 'secret-key', fetchFn)).rejects.toThrow(
      'LatLng responded with HTTP 429',
    );
  });
});
