import request from 'supertest';
import { app } from '../app';
import { SESSION_COOKIE } from '../auth/cookies';
import { signSessionToken } from '../auth/jwt';
import { withTransaction, query } from '../db/pool';
import type { GroupRow, PlaceRow } from '../db/types';

jest.mock('../db/pool', () => ({ query: jest.fn(), withTransaction: jest.fn() }));

const mockQuery = query as unknown as jest.Mock;
const mockWithTransaction = withTransaction as unknown as jest.Mock;

const USER_ID = 7;
const ORIGIN = 'http://localhost:5173';
const cookie = `${SESSION_COOKIE}=${signSessionToken(USER_ID, 'crew')}`;

function getReq(path: string): request.Test {
  return request(app).get(path).set('Cookie', cookie);
}

function postReq(path: string, body: unknown): request.Test {
  return request(app).post(path).set('Cookie', cookie).set('Origin', ORIGIN).send(body as object);
}

function patchReq(path: string, body: unknown): request.Test {
  return request(app).patch(path).set('Cookie', cookie).set('Origin', ORIGIN).send(body as object);
}

function deleteReq(path: string): request.Test {
  return request(app).delete(path).set('Cookie', cookie).set('Origin', ORIGIN);
}

function makeGroup(overrides: Partial<GroupRow> = {}): GroupRow {
  return {
    id: 11,
    port_id: 1,
    owner_id: USER_ID,
    name: 'Cafe Crawl',
    description: null,
    meetup_at: null,
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

function makeSummary(overrides: Partial<GroupRow> = {}) {
  return { ...makeGroup(overrides), member_count: 3, is_member: true };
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
  mockWithTransaction.mockReset();
});

describe('GET /api/groups', () => {
  it('requires a session', async () => {
    const res = await request(app).get('/api/groups?portId=1');
    expect(res.status).toBe(401);
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('lists groups with member count and membership flag', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [makeSummary()] });

    const res = await getReq('/api/groups?portId=1');

    expect(res.status).toBe(200);
    expect(res.body.groups[0].member_count).toBe(3);
    expect(res.body.groups[0].is_member).toBe(true);
    expect(mockQuery.mock.calls[0][1]).toEqual([1, USER_ID]);
  });

  it('rejects a missing portId', async () => {
    const res = await getReq('/api/groups');

    expect(res.status).toBe(400);
    expect(res.body.fields).toHaveProperty('portId');
    expect(mockQuery).not.toHaveBeenCalled();
  });
});

describe('POST /api/groups', () => {
  it('creates the group and owner membership in one transaction', async () => {
    mockWithTransaction.mockImplementation(async (work: (client: unknown) => unknown) =>
      work({ query: mockQuery }),
    );
    mockQuery
      .mockResolvedValueOnce({ rows: [{ id: 1 }] })
      .mockResolvedValueOnce({ rows: [makeGroup()] })
      .mockResolvedValueOnce({ rows: [] });

    const res = await postReq('/api/groups', { portId: 1, name: 'Cafe Crawl' });

    expect(res.status).toBe(201);
    expect(res.body.group).toMatchObject({ id: 11, member_count: 1, is_member: true });
    expect(mockWithTransaction).toHaveBeenCalledTimes(1);
    expect(mockQuery.mock.calls[1][0]).toContain('INSERT INTO groups');
    expect(mockQuery.mock.calls[2][0]).toContain('INSERT INTO group_members');
  });

  it('rejects invalid input without touching the database', async () => {
    const res = await postReq('/api/groups', { portId: 1 });

    expect(res.status).toBe(400);
    expect(res.body.fields).toHaveProperty('name');
    expect(mockQuery).not.toHaveBeenCalled();
    expect(mockWithTransaction).not.toHaveBeenCalled();
  });

  it('rejects an unknown port', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const res = await postReq('/api/groups', { portId: 9, name: 'Cafe Crawl' });

    expect(res.status).toBe(400);
    expect(res.body.fields).toHaveProperty('portId');
    expect(mockWithTransaction).not.toHaveBeenCalled();
  });
});

describe('GET /api/groups/:id', () => {
  it('returns the group, its members and its places', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [makeSummary()] })
      .mockResolvedValueOnce({ rows: [{ id: 7, name: 'Demo Crew', vessel: 'MV Horizon' }] })
      .mockResolvedValueOnce({ rows: [makePlace()] });

    const res = await getReq('/api/groups/11');

    expect(res.status).toBe(200);
    expect(res.body.group.id).toBe(11);
    expect(res.body.members).toEqual([{ id: 7, name: 'Demo Crew', vessel: 'MV Horizon' }]);
    expect(res.body.places[0].id).toBe(5);
    expect(res.body.members[0].email).toBeUndefined();
  });

  it('hides the crew list from users who have not joined', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ ...makeSummary({ owner_id: 8 }), is_member: false }] })
      .mockResolvedValueOnce({ rows: [makePlace()] });

    const res = await getReq('/api/groups/11');

    expect(res.status).toBe(200);
    expect(res.body.group.is_member).toBe(false);
    expect(res.body.members).toEqual([]);
    expect(res.body.places).toHaveLength(1);
  });

  it('returns 404 for an unknown group', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const res = await getReq('/api/groups/999');

    expect(res.status).toBe(404);
  });

  it('rejects a non-numeric id', async () => {
    const res = await getReq('/api/groups/abc');

    expect(res.status).toBe(400);
    expect(mockQuery).not.toHaveBeenCalled();
  });
});

describe('PATCH /api/groups/:id', () => {
  it('lets the owner update the group', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [makeGroup()] })
      .mockResolvedValueOnce({ rows: [makeGroup({ name: 'New Name' })], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [makeSummary({ name: 'New Name' })] });

    const res = await patchReq('/api/groups/11', { name: 'New Name' });

    expect(res.status).toBe(200);
    expect(res.body.group.name).toBe('New Name');
  });

  it('forbids a non-owner', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [makeGroup({ owner_id: 8 })] });

    const res = await patchReq('/api/groups/11', { name: 'Hijacked' });

    expect(res.status).toBe(403);
    expect(res.body.error).toBe('Forbidden');
    expect(mockQuery).toHaveBeenCalledTimes(1);
  });

  it('returns 404 for an unknown group', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const res = await patchReq('/api/groups/999', { name: 'Nope' });

    expect(res.status).toBe(404);
  });

  it('requires at least one field', async () => {
    const res = await patchReq('/api/groups/11', {});

    expect(res.status).toBe(400);
    expect(mockQuery).not.toHaveBeenCalled();
  });
});

describe('DELETE /api/groups/:id', () => {
  it('lets the owner delete the group', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [makeGroup()] })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });

    const res = await deleteReq('/api/groups/11');

    expect(res.status).toBe(204);
    expect(mockQuery.mock.calls[1][0]).toContain('DELETE FROM groups');
  });

  it('forbids a non-owner', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [makeGroup({ owner_id: 8 })] });

    const res = await deleteReq('/api/groups/11');

    expect(res.status).toBe(403);
    expect(mockQuery).toHaveBeenCalledTimes(1);
  });
});

describe('POST /api/groups/:id/members', () => {
  it('joins a group', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [makeGroup()] })
      .mockResolvedValueOnce({ rows: [] });

    const res = await postReq('/api/groups/11/members', {});

    expect(res.status).toBe(204);
    expect(mockQuery.mock.calls[1][0]).toContain('INSERT INTO group_members');
  });

  it('returns 404 for an unknown group', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const res = await postReq('/api/groups/999/members', {});

    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/groups/:id/members', () => {
  it('lets a member leave', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [makeGroup({ owner_id: 8 })] })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });

    const res = await deleteReq('/api/groups/11/members');

    expect(res.status).toBe(204);
    expect(mockQuery.mock.calls[1][0]).toContain('DELETE FROM group_members');
  });

  it('forbids the owner from leaving', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [makeGroup()] });

    const res = await deleteReq('/api/groups/11/members');

    expect(res.status).toBe(403);
    expect(res.body.error).toBe('Owner cannot leave the group');
    expect(mockQuery).toHaveBeenCalledTimes(1);
  });

  it('returns 404 when not a member', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [makeGroup({ owner_id: 8 })] })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const res = await deleteReq('/api/groups/11/members');

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Not a member');
  });
});

describe('POST /api/groups/:id/places', () => {
  it('adds a place that belongs to the group port when the requester is a member', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [makeGroup()] })
      .mockResolvedValueOnce({ rows: [{ present: 1 }] })
      .mockResolvedValueOnce({ rows: [makePlace()] })
      .mockResolvedValueOnce({ rows: [] });

    const res = await postReq('/api/groups/11/places', { placeId: 5 });

    expect(res.status).toBe(204);
    expect(mockQuery.mock.calls[3][0]).toContain('INSERT INTO group_places');
  });

  it('forbids a non-member', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [makeGroup()] })
      .mockResolvedValueOnce({ rows: [] });

    const res = await postReq('/api/groups/11/places', { placeId: 5 });

    expect(res.status).toBe(403);
    expect(mockQuery).toHaveBeenCalledTimes(2);
  });

  it('rejects a place at another port', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [makeGroup()] })
      .mockResolvedValueOnce({ rows: [{ present: 1 }] })
      .mockResolvedValueOnce({ rows: [makePlace({ port_id: 2 })] });

    const res = await postReq('/api/groups/11/places', { placeId: 5 });

    expect(res.status).toBe(400);
    expect(res.body.fields).toHaveProperty('placeId');
  });

  it('rejects an unknown place', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [makeGroup()] })
      .mockResolvedValueOnce({ rows: [{ present: 1 }] })
      .mockResolvedValueOnce({ rows: [] });

    const res = await postReq('/api/groups/11/places', { placeId: 999 });

    expect(res.status).toBe(400);
    expect(res.body.fields).toHaveProperty('placeId');
  });
});
