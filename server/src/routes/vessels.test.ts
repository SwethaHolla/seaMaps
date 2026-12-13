import request from 'supertest';
import { app } from '../app';
import { SESSION_COOKIE } from '../auth/cookies';
import { signSessionToken } from '../auth/jwt';
import { query } from '../db/pool';

jest.mock('../db/pool', () => ({ query: jest.fn() }));

const mockQuery = query as unknown as jest.Mock;

const cookie = `${SESSION_COOKIE}=${signSessionToken(7, 'crew')}`;

function get(path: string): request.Test {
  return request(app).get(path).set('Cookie', cookie);
}

beforeEach(() => {
  mockQuery.mockReset();
});

describe('GET /api/vessels/:mmsi', () => {
  it('requires a session', async () => {
    const res = await request(app).get('/api/vessels/123456789');
    expect(res.status).toBe(401);
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('rejects an invalid MMSI', async () => {
    const res = await get('/api/vessels/123');
    expect(res.status).toBe(400);
    expect(res.body.fields).toHaveProperty('mmsi');
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('returns the newest position for the MMSI', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          mmsi: '123456789',
          name: 'MV Horizon',
          lat: 51.95,
          lng: 4.5,
          sog: 12.4,
          cog: 86.7,
          heading: 87,
          updated_at: new Date('2026-01-01T00:00:00.000Z'),
        },
      ],
    });

    const res = await get('/api/vessels/123456789');

    expect(res.status).toBe(200);
    expect(res.body.ship).toEqual({
      mmsi: '123456789',
      name: 'MV Horizon',
      lat: 51.95,
      lng: 4.5,
      sog: 12.4,
      cog: 86.7,
      heading: 87,
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    expect(mockQuery.mock.calls[0][1]).toEqual(['123456789']);
  });

  it('returns null when the MMSI has no known position', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const res = await get('/api/vessels/123456789');

    expect(res.status).toBe(200);
    expect(res.body.ship).toBeNull();
  });
});
