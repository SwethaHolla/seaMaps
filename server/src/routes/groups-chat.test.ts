import request from 'supertest';
import { app } from '../app';
import { SESSION_COOKIE } from '../auth/cookies';
import { signSessionToken } from '../auth/jwt';
import { query } from '../db/pool';
import type { GroupRow } from '../db/types';

jest.mock('../db/pool', () => ({ query: jest.fn(), withTransaction: jest.fn() }));

const mockQuery = query as unknown as jest.Mock;

const USER_ID = 7;
const ORIGIN = 'http://localhost:5173';
const cookie = `${SESSION_COOKIE}=${signSessionToken(USER_ID, 'crew')}`;

function getReq(path: string): request.Test {
  return request(app).get(path).set('Cookie', cookie);
}

function postReq(path: string, body: unknown): request.Test {
  return request(app).post(path).set('Cookie', cookie).set('Origin', ORIGIN).send(body as object);
}

function makeGroup(overrides: Partial<GroupRow> = {}): GroupRow {
  return {
    id: 11,
    port_id: 1,
    owner_id: 8,
    name: 'Cafe Crawl',
    description: null,
    meetup_at: null,
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

function makeMessage(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    senderId: USER_ID,
    senderName: 'Demo Crew',
    body: 'Hello crew',
    createdAt: new Date('2026-01-02T00:00:00.000Z'),
    ...overrides,
  };
}

const READER = { userId: USER_ID, name: 'Demo Crew', lastReadMessageId: null };

beforeEach(() => {
  mockQuery.mockReset();
});

describe('GET /api/groups/:id/messages', () => {
  it('requires a session', async () => {
    const res = await request(app).get('/api/groups/11/messages');
    expect(res.status).toBe(401);
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('forbids a non-member', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [makeGroup()] }).mockResolvedValueOnce({ rows: [] });

    const res = await getReq('/api/groups/11/messages');

    expect(res.status).toBe(403);
    expect(res.body.error).toBe('Forbidden');
  });

  it('returns messages, readers and hasMore for the newest page', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [makeGroup()] })
      .mockResolvedValueOnce({ rows: [{ present: 1 }] })
      .mockResolvedValueOnce({
        rows: [makeMessage({ id: 3 }), makeMessage({ id: 2 }), makeMessage({ id: 1 })],
      })
      .mockResolvedValueOnce({ rows: [READER] });

    const res = await getReq('/api/groups/11/messages');

    expect(res.status).toBe(200);
    expect(res.body.messages.map((m: { id: number }) => m.id)).toEqual([1, 2, 3]);
    expect(res.body.readers).toEqual([READER]);
    expect(res.body.hasMore).toBe(false);
    expect(res.body.messages[0]).toMatchObject({ senderId: USER_ID, senderName: 'Demo Crew' });
  });

  it('paginates forward with after (ascending)', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [makeGroup()] })
      .mockResolvedValueOnce({ rows: [{ present: 1 }] })
      .mockResolvedValueOnce({ rows: [makeMessage({ id: 6 }), makeMessage({ id: 7 })] })
      .mockResolvedValueOnce({ rows: [READER] });

    const res = await getReq('/api/groups/11/messages?after=5');

    expect(res.status).toBe(200);
    const [sql, params] = mockQuery.mock.calls[2];
    expect(sql).toContain('m.id > $2');
    expect(params).toEqual([11, 5, 51]);
    expect(res.body.messages.map((m: { id: number }) => m.id)).toEqual([6, 7]);
  });

  it('paginates backwards with before (oldest-to-newest)', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [makeGroup()] })
      .mockResolvedValueOnce({ rows: [{ present: 1 }] })
      .mockResolvedValueOnce({ rows: [makeMessage({ id: 4 }), makeMessage({ id: 3 })] })
      .mockResolvedValueOnce({ rows: [READER] });

    const res = await getReq('/api/groups/11/messages?before=5&limit=20');

    expect(res.status).toBe(200);
    const [sql, params] = mockQuery.mock.calls[2];
    expect(sql).toContain('m.id < $2');
    expect(params).toEqual([11, 5, 21]);
    expect(res.body.messages.map((m: { id: number }) => m.id)).toEqual([3, 4]);
  });

  it('rejects a limit above 100', async () => {
    const res = await getReq('/api/groups/11/messages?limit=101');

    expect(res.status).toBe(400);
    expect(res.body.fields).toHaveProperty('limit');
    expect(mockQuery).not.toHaveBeenCalled();
  });
});

describe('POST /api/groups/:id/messages', () => {
  it('forbids a non-member', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [makeGroup()] }).mockResolvedValueOnce({ rows: [] });

    const res = await postReq('/api/groups/11/messages', { body: 'Hello' });

    expect(res.status).toBe(403);
  });

  it('creates a message and returns 201', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [makeGroup()] })
      .mockResolvedValueOnce({ rows: [{ present: 1 }] })
      .mockResolvedValueOnce({ rows: [makeMessage({ body: 'Hello crew' })] });

    const res = await postReq('/api/groups/11/messages', { body: '  Hello crew  ' });

    expect(res.status).toBe(201);
    expect(res.body.message).toMatchObject({ senderId: USER_ID, body: 'Hello crew' });
    const [, params] = mockQuery.mock.calls[2];
    expect(params).toEqual([11, USER_ID, 'Hello crew']);
  });

  it('rejects a body over 1000 characters', async () => {
    const res = await postReq('/api/groups/11/messages', { body: 'a'.repeat(1001) });

    expect(res.status).toBe(400);
    expect(res.body.fields).toHaveProperty('body');
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('rejects an empty body', async () => {
    const res = await postReq('/api/groups/11/messages', { body: '   ' });

    expect(res.status).toBe(400);
    expect(res.body.fields).toHaveProperty('body');
    expect(mockQuery).not.toHaveBeenCalled();
  });
});

describe('POST /api/groups/:id/read', () => {
  it('forbids a non-member', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [makeGroup()] }).mockResolvedValueOnce({ rows: [] });

    const res = await postReq('/api/groups/11/read', { lastMessageId: 3 });

    expect(res.status).toBe(403);
  });

  it('rejects a message from another group', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [makeGroup()] })
      .mockResolvedValueOnce({ rows: [{ present: 1 }] })
      .mockResolvedValueOnce({ rows: [] });

    const res = await postReq('/api/groups/11/read', { lastMessageId: 999 });

    expect(res.status).toBe(400);
    expect(res.body.fields).toHaveProperty('lastMessageId');
  });

  it('marks the message read and only moves the marker forward', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [makeGroup()] })
      .mockResolvedValueOnce({ rows: [{ present: 1 }] })
      .mockResolvedValueOnce({ rows: [{ id: 3 }] })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });

    const res = await postReq('/api/groups/11/read', { lastMessageId: 3 });

    expect(res.status).toBe(204);
    const [sql, params] = mockQuery.mock.calls[3];
    expect(sql).toContain('GREATEST(COALESCE(last_read_message_id, 0), $3)');
    expect(params).toEqual([11, USER_ID, 3]);
  });
});

describe('GET /api/me/groups', () => {
  it('returns joined groups in a single query with unread count and last message', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          id: 11,
          name: 'Cafe Crawl',
          portName: 'Rotterdam',
          portTimezone: 'Europe/Amsterdam',
          meetupAt: new Date('2026-01-05T10:00:00.000Z'),
          memberCount: 3,
          unreadCount: 2,
          lastMessageId: 30,
          lastMessageSenderName: 'Alex Mensah',
          lastMessageBody: 'See you at the gangway',
          lastMessageCreatedAt: new Date('2026-01-03T00:00:00.000Z'),
        },
      ],
    });

    const res = await getReq('/api/me/groups');

    expect(res.status).toBe(200);
    expect(mockQuery).toHaveBeenCalledTimes(1);
    expect(res.body.groups[0]).toMatchObject({
      id: 11,
      portName: 'Rotterdam',
      portTimezone: 'Europe/Amsterdam',
      memberCount: 3,
      unreadCount: 2,
      lastMessage: { id: 30, senderName: 'Alex Mensah', body: 'See you at the gangway' },
    });
    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toContain('LEFT JOIN LATERAL');
    expect(params).toEqual([USER_ID]);
  });

  it('returns a null last message for a group with no messages', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          id: 12,
          name: 'Empty Group',
          portName: 'Rotterdam',
          portTimezone: 'Europe/Amsterdam',
          meetupAt: null,
          memberCount: 1,
          unreadCount: 0,
          lastMessageId: null,
          lastMessageSenderName: null,
          lastMessageBody: null,
          lastMessageCreatedAt: null,
        },
      ],
    });

    const res = await getReq('/api/me/groups');

    expect(res.status).toBe(200);
    expect(res.body.groups[0].lastMessage).toBeNull();
  });
});
