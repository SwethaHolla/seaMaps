import request from 'supertest';
import { app } from '../app';
import { SESSION_COOKIE } from '../auth/cookies';
import { signSessionToken } from '../auth/jwt';
import { query } from '../db/pool';
import type { PlaceRow, PortRow } from '../db/types';

jest.mock('../db/pool', () => ({ query: jest.fn() }));

const mockQuery = query as unknown as jest.Mock;

const USER_ID = 7;
const cookie = `${SESSION_COOKIE}=${signSessionToken(USER_ID, 'crew')}`;

function get(path: string): request.Test {
  return request(app).get(path).set('Cookie', cookie);
}

function makePort(overrides: Partial<PortRow> = {}): PortRow {
  return { id: 1, name: 'Rotterdam', country: 'Netherlands', lat: 51.95, lng: 4.14, ...overrides };
}

function makeShip(overrides: Record<string, unknown> = {}) {
  return {
    mmsi: '123456789',
    name: 'MV Horizon',
    lat: 51.95,
    lng: 4.5,
    sog: 12.4,
    cog: 86.7,
    heading: 87,
    updated_at: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

function makePlace(overrides: Partial<PlaceRow> = {}): PlaceRow {
  return {
    id: 5,
    osm_id: 'node/1',
    port_id: 1,
    name: 'Koffie Cafe',
    category: 'cafe',
    lat: 51.96,
    lng: 4.15,
    address: null,
    opening_hours: null,
    fetched_at: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

beforeEach(() => {
  mockQuery.mockReset();
});

describe('GET /api/ports', () => {
  it('requires a session', async () => {
    const res = await request(app).get('/api/ports');
    expect(res.status).toBe(401);
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('lists ports', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [makePort()] });

    const res = await get('/api/ports');

    expect(res.status).toBe(200);
    expect(res.body.ports).toEqual([makePort()]);
  });
});

describe('GET /api/ports/:id/vessels', () => {
  it('requires a session', async () => {
    const res = await request(app).get('/api/ports/1/vessels');
    expect(res.status).toBe(401);
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('rejects a non-numeric port id', async () => {
    const res = await get('/api/ports/abc/vessels');
    expect(res.status).toBe(400);
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown port', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const res = await get('/api/ports/999/vessels');

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Port not found');
  });

  it('lists vessels near the port', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ id: 1 }] })
      .mockResolvedValueOnce({ rows: [makeShip()] });

    const res = await get('/api/ports/1/vessels');

    expect(res.status).toBe(200);
    expect(res.body.vessels).toEqual([
      {
        mmsi: '123456789',
        name: 'MV Horizon',
        lat: 51.95,
        lng: 4.5,
        sog: 12.4,
        cog: 86.7,
        heading: 87,
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ]);
    expect(mockQuery.mock.calls[1][1]).toEqual([1]);
  });
});

describe('GET /api/places', () => {
  it('returns places with distance, filtering by category and applying the limit', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ ...makePlace(), distance_km: 0.2 }] });

    const res = await get('/api/places?portId=1&category=cafe&lat=51.91&lng=4.41&limit=10');

    expect(res.status).toBe(200);
    expect(res.body.places[0].distance_km).toBe(0.2);

    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toContain('distance_km');
    expect(sql).toContain('p.category = $4');
    expect(params).toEqual([1, 51.91, 4.41, 'cafe', 10]);
  });

  it('defaults the limit to 50 and the origin to the port when lat/lng are omitted', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const res = await get('/api/places?portId=3');

    expect(res.status).toBe(200);
    const [, params] = mockQuery.mock.calls[0];
    expect(params).toEqual([3, null, null, 50]);
  });

  it('rejects a limit above 200', async () => {
    const res = await get('/api/places?portId=1&limit=500');

    expect(res.status).toBe(400);
    expect(res.body.fields).toHaveProperty('limit');
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('rejects an unknown category', async () => {
    const res = await get('/api/places?portId=1&category=zoo');

    expect(res.status).toBe(400);
    expect(res.body.fields).toHaveProperty('category');
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('rejects lat without lng', async () => {
    const res = await get('/api/places?portId=1&lat=51.9');

    expect(res.status).toBe(400);
    expect(res.body.fields).toHaveProperty('lat');
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('rejects a missing portId', async () => {
    const res = await get('/api/places');

    expect(res.status).toBe(400);
    expect(res.body.fields).toHaveProperty('portId');
    expect(mockQuery).not.toHaveBeenCalled();
  });
});

describe('GET /api/places/:id', () => {
  it('returns a single place', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [makePlace()] });

    const res = await get('/api/places/5');

    expect(res.status).toBe(200);
    expect(res.body.place.id).toBe(5);
  });

  it('returns 404 for an unknown place', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const res = await get('/api/places/999');

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Place not found');
  });

  it('rejects a non-numeric id', async () => {
    const res = await get('/api/places/abc');

    expect(res.status).toBe(400);
    expect(mockQuery).not.toHaveBeenCalled();
  });
});

describe('GET /api/crew/:id', () => {
  const profile = {
    id: USER_ID,
    name: 'Demo Crew',
    vessel: 'MV Horizon',
    role: 'crew',
    next_port_name: 'Rotterdam',
  };

  it('lets a user read their own profile without a group lookup', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [profile] });

    const res = await get(`/api/crew/${USER_ID}`);

    expect(res.status).toBe(200);
    expect(res.body.crew).toEqual(profile);
    expect(res.body.crew.email).toBeUndefined();
    expect(mockQuery).toHaveBeenCalledTimes(1);
  });

  it('returns 404 when your own profile is missing', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const res = await get(`/api/crew/${USER_ID}`);

    expect(res.status).toBe(404);
  });

  it('forbids reading a user who shares no group', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const res = await get('/api/crew/8');

    expect(res.status).toBe(403);
    expect(res.body.error).toBe('Forbidden');
    expect(mockQuery).toHaveBeenCalledTimes(1);
  });

  it('allows reading a user who shares a group', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ shared: 1 }] })
      .mockResolvedValueOnce({ rows: [{ ...profile, id: 8 }] });

    const res = await get('/api/crew/8');

    expect(res.status).toBe(200);
    expect(res.body.crew.id).toBe(8);
    expect(mockQuery).toHaveBeenCalledTimes(2);
  });

  it('rejects an invalid id', async () => {
    const res = await get('/api/crew/xyz');

    expect(res.status).toBe(400);
    expect(mockQuery).not.toHaveBeenCalled();
  });
});
