import request from 'supertest';
import { app } from '../app';
import { SESSION_COOKIE } from '../auth/cookies';
import { signSessionToken } from '../auth/jwt';
import { config } from '../config';
import { fetchCafesAndRestaurants, searchPointsForPort } from '../db/place-sources';
import { listPlaces, upsertPlaces } from '../db/places';
import { findPortById } from '../db/ports';
import type { PortRow } from '../db/types';

jest.mock('../db/place-sources', () => ({
  searchPointsForPort: jest.fn(),
  fetchCafesAndRestaurants: jest.fn(),
}));

jest.mock('../db/places', () => ({
  listPlaces: jest.fn(),
  findPlaceById: jest.fn(),
  upsertPlaces: jest.fn(),
}));

jest.mock('../db/ports', () => ({ findPortById: jest.fn() }));

const mockSearchPoints = searchPointsForPort as unknown as jest.Mock;
const mockFetchPlaces = fetchCafesAndRestaurants as unknown as jest.Mock;
const mockListPlaces = listPlaces as unknown as jest.Mock;
const mockUpsertPlaces = upsertPlaces as unknown as jest.Mock;
const mockFindPort = findPortById as unknown as jest.Mock;

const ORIGIN = 'http://localhost:5173';
const cookie = `${SESSION_COOKIE}=${signSessionToken(7, 'crew')}`;

const PORT: PortRow = {
  id: 1,
  name: 'Rotterdam',
  country: 'Netherlands',
  lat: 51.9494,
  lng: 4.1052,
};

const SEED_PLACE = {
  osmId: 'node/9',
  name: 'Near Cafe',
  category: 'cafe',
  lat: 51.92,
  lng: 4.48,
  address: null,
  openingHours: null,
};

const PLACES = [
  {
    id: 9,
    osm_id: 'node/9',
    port_id: 1,
    name: 'Near Cafe',
    category: 'cafe',
    lat: 51.92,
    lng: 4.48,
    address: null,
    opening_hours: null,
    fetched_at: '2026-01-01T00:00:00.000Z',
  },
];

function postRefresh(body: unknown): request.Test {
  return request(app)
    .post('/api/places/refresh')
    .set('Cookie', cookie)
    .set('Origin', ORIGIN)
    .send(body as object);
}

beforeEach(() => {
  jest.clearAllMocks();
  config.LATLNG_API_KEY = 'test-latlng-key';
});

describe('POST /api/places/refresh', () => {
  it('requires a session', async () => {
    const res = await request(app)
      .post('/api/places/refresh')
      .set('Origin', ORIGIN)
      .send({ portId: 1 });
    expect(res.status).toBe(401);
    expect(mockFindPort).not.toHaveBeenCalled();
  });

  it('rejects an invalid body', async () => {
    const res = await postRefresh({ portId: 'nope' });
    expect(res.status).toBe(400);
    expect(res.body.fields).toHaveProperty('portId');
    expect(mockFindPort).not.toHaveBeenCalled();
  });

  it('returns 503 when no LatLng key is configured', async () => {
    config.LATLNG_API_KEY = undefined;

    const res = await postRefresh({ portId: 1 });

    expect(res.status).toBe(503);
    expect(res.body.error).toMatch(/unavailable/i);
    expect(mockFindPort).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown port', async () => {
    mockFindPort.mockResolvedValue(null);

    const res = await postRefresh({ portId: 99 });

    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/not found/i);
  });

  it('fetches places around the port and its city, then returns the stored places', async () => {
    const searchPoints = [
      { lat: PORT.lat, lng: PORT.lng },
      { lat: 51.9225, lng: 4.4792 },
    ];
    mockFindPort.mockResolvedValue(PORT);
    mockSearchPoints.mockReturnValue(searchPoints);
    mockFetchPlaces.mockResolvedValue([SEED_PLACE]);
    mockListPlaces.mockResolvedValue(PLACES);

    const res = await postRefresh({ portId: 1 });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ places: PLACES });
    expect(mockFindPort).toHaveBeenCalledWith(1);
    expect(mockSearchPoints).toHaveBeenCalledWith(PORT);
    expect(mockFetchPlaces).toHaveBeenCalledWith(searchPoints, {
      latLngKey: 'test-latlng-key',
      googlePlacesKey: config.GOOGLE_PLACES_API_KEY ?? null,
    });
    expect(mockUpsertPlaces).toHaveBeenCalledWith(1, [SEED_PLACE]);
    expect(mockListPlaces).toHaveBeenCalledWith({ portId: 1, limit: 200 });
  });

  it('skips the upsert when no places were found', async () => {
    mockFindPort.mockResolvedValue(PORT);
    mockSearchPoints.mockReturnValue([{ lat: PORT.lat, lng: PORT.lng }]);
    mockFetchPlaces.mockResolvedValue([]);
    mockListPlaces.mockResolvedValue([]);

    const res = await postRefresh({ portId: 1 });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ places: [] });
    expect(mockUpsertPlaces).not.toHaveBeenCalled();
  });
});
