import {
  buildGooglePlacesBody,
  GOOGLE_PLACES_FIELD_MASK,
  GOOGLE_PLACES_MAX_RESULTS,
  GOOGLE_PLACES_RADIUS_M,
  fetchGooglePlaces,
  toGoogleSeedPlaces,
} from './google-places';

describe('buildGooglePlacesBody', () => {
  it('searches a 3 km circle for restaurants with a 20 result cap', () => {
    const body = buildGooglePlacesBody(51.9494, 4.1052, 'restaurant');

    expect(body.includedTypes).toEqual(['restaurant']);
    expect(body.maxResultCount).toBe(GOOGLE_PLACES_MAX_RESULTS);
    expect(body.locationRestriction.circle.center).toEqual({
      latitude: 51.9494,
      longitude: 4.1052,
    });
    expect(body.locationRestriction.circle.radius).toBe(GOOGLE_PLACES_RADIUS_M);
  });
});

describe('toGoogleSeedPlaces', () => {
  it('converts Google restaurants into seed places', () => {
    expect(
      toGoogleSeedPlaces(
        {
          places: [
            {
              id: 'ChIJabc123',
              displayName: { text: ' Harbour Kitchen ' },
              location: { latitude: 51.9, longitude: 4.1 },
              formattedAddress: 'Pier 1, Rotterdam',
            },
          ],
        },
        'restaurant',
      ),
    ).toEqual([
      {
        osmId: 'ChIJabc123',
        name: 'Harbour Kitchen',
        category: 'restaurant',
        lat: 51.9,
        lng: 4.1,
        address: 'Pier 1, Rotterdam',
        openingHours: null,
      },
    ]);
  });

  it('skips places without an id, name or coordinates', () => {
    expect(
      toGoogleSeedPlaces(
        {
          places: [
            { displayName: { text: 'No id' }, location: { latitude: 1, longitude: 2 } },
            { id: 'a', displayName: { text: ' ' }, location: { latitude: 1, longitude: 2 } },
            { id: 'b', displayName: { text: 'No coords' } },
          ],
        },
        'restaurant',
      ),
    ).toEqual([]);
  });
});

describe('fetchGooglePlaces', () => {
  it('posts the key, field mask and body, then returns parsed places', async () => {
    const fetchFn = jest.fn(async () => ({
      ok: true,
      json: async () => ({
        places: [
          {
            id: 'ChIJ9',
            displayName: { text: 'Dock Grill' },
            location: { latitude: 51.9, longitude: 4.1 },
          },
        ],
      }),
    })) as unknown as typeof fetch;

    const places = await fetchGooglePlaces(51.9494, 4.1052, 'restaurant', 'secret-key', fetchFn);

    expect(fetchFn).toHaveBeenCalledWith(
      'https://places.googleapis.com/v1/places:searchNearby',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'X-Goog-Api-Key': 'secret-key',
          'X-Goog-FieldMask': GOOGLE_PLACES_FIELD_MASK,
        }),
      }),
    );
    expect(places).toHaveLength(1);
    expect(places[0].name).toBe('Dock Grill');
  });

  it('throws when Google responds with an error', async () => {
    const fetchFn = jest.fn(async () => ({ ok: false, status: 403 })) as unknown as typeof fetch;

    await expect(
      fetchGooglePlaces(51.9494, 4.1052, 'restaurant', 'secret-key', fetchFn),
    ).rejects.toThrow('Google Places responded with HTTP 403');
  });
});
