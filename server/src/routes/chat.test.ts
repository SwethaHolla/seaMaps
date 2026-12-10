import request from 'supertest';
import { app } from '../app';
import { SESSION_COOKIE } from '../auth/cookies';
import { signSessionToken } from '../auth/jwt';
import { generateReply } from '../ai/gemini';
import { query } from '../db/pool';

jest.mock('../db/pool', () => ({ query: jest.fn() }));
jest.mock('../ai/gemini', () => ({ generateReply: jest.fn() }));

const mockQuery = query as unknown as jest.Mock;
const mockGenerateReply = generateReply as unknown as jest.Mock;

const ORIGIN = 'http://localhost:5173';
const UNAVAILABLE = 'Assistant unavailable, try again later';

let userCounter = 100;

function freshCookie(): string {
  userCounter += 1;
  return `${SESSION_COOKIE}=${signSessionToken(userCounter, 'crew')}`;
}

function post(body: unknown, cookie = freshCookie()): request.Test {
  return request(app).post('/api/chat').set('Cookie', cookie).set('Origin', ORIGIN).send(body as object);
}

const port = { id: 1, name: 'Rotterdam', lat: 51.95, lng: 4.14 };
const placeA = {
  id: 5,
  name: 'Koffie Cafe',
  category: 'cafe',
  opening_hours: '07:00-18:00',
  distance_km: 0.4,
};
const placeB = { id: 9, name: 'Harbor Bar', category: 'bar', opening_hours: null, distance_km: 0.9 };

beforeEach(() => {
  mockQuery.mockReset();
  mockGenerateReply.mockReset();
});

describe('POST /api/chat', () => {
  it('requires a session', async () => {
    const res = await request(app).post('/api/chat').set('Origin', ORIGIN).send({ message: 'Hi' });

    expect(res.status).toBe(401);
    expect(mockQuery).not.toHaveBeenCalled();
    expect(mockGenerateReply).not.toHaveBeenCalled();
  });

  it('rejects invalid input', async () => {
    const res = await post({ history: [] });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid input');
    expect(res.body.fields).toHaveProperty('message');
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('rejects more than six history entries', async () => {
    const history = Array.from({ length: 7 }, () => ({ role: 'user', text: 'hi' }));

    const res = await post({ message: 'Hello', history });

    expect(res.status).toBe(400);
    expect(res.body.fields).toHaveProperty('history');
  });

  it('asks the user to set a next port first', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const res = await post({ message: 'Where can I eat?', history: [] });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('next port');
    expect(mockGenerateReply).not.toHaveBeenCalled();
  });

  it('returns the reply with referenced places and no raw markers', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [port] })
      .mockResolvedValueOnce({ rows: [placeA, placeB] });
    mockGenerateReply.mockResolvedValue('Try [#1] for coffee, or [#2] later.');

    const res = await post({ message: 'Where can I get coffee?', history: [{ role: 'user', text: 'Hi' }] });

    expect(res.status).toBe(200);
    expect(res.body.reply).toBe('Try Koffie Cafe for coffee, or Harbor Bar later.');
    expect(res.body.reply).not.toContain('[#');
    expect(res.body.places).toEqual([
      { id: 5, name: 'Koffie Cafe', category: 'cafe' },
      { id: 9, name: 'Harbor Bar', category: 'bar' },
    ]);

    const [systemInstruction, history, message] = mockGenerateReply.mock.calls[0];
    expect(systemInstruction).toContain('at Rotterdam');
    expect(systemInstruction).toContain('1. Koffie Cafe');
    expect(history).toEqual([{ role: 'user', text: 'Hi' }]);
    expect(message).toBe('Where can I get coffee?');
  });

  it('passes placeId through so that place is ordered first', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [port] })
      .mockResolvedValueOnce({ rows: [placeA, placeB] });
    mockGenerateReply.mockResolvedValue('Try [#1].');

    const res = await post({ message: 'Tell me about this place', history: [], placeId: 5 });

    expect(res.status).toBe(200);
    expect(mockQuery.mock.calls[1][1]).toEqual([1, 5, 51.95, 4.14, 30]);
  });

  it('returns 503 when Gemini fails', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [port] })
      .mockResolvedValueOnce({ rows: [placeA] });
    mockGenerateReply.mockRejectedValue(new Error('quota exceeded'));

    const res = await post({ message: 'Hi', history: [] });

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: UNAVAILABLE });
  });

  it('returns 503 when Gemini returns an empty reply', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [port] })
      .mockResolvedValueOnce({ rows: [placeA] });
    mockGenerateReply.mockResolvedValue('   ');

    const res = await post({ message: 'Hi', history: [] });

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: UNAVAILABLE });
  });

  it('returns 503 when the assistant references a place outside the list', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [port] })
      .mockResolvedValueOnce({ rows: [placeA] });
    mockGenerateReply.mockResolvedValue('Try [#99].');

    const res = await post({ message: 'Hi', history: [] });

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: UNAVAILABLE });
  });

  it('limits each user to 20 requests per hour', async () => {
    const cookie = freshCookie();
    mockQuery.mockImplementation((sql: string) =>
      Promise.resolve({ rows: sql.includes('FROM users') ? [port] : [placeA] }),
    );
    mockGenerateReply.mockResolvedValue('Try [#1].');

    for (let i = 0; i < 20; i += 1) {
      const res = await post({ message: 'Hi', history: [] }, cookie);
      expect(res.status).toBe(200);
    }

    const blocked = await post({ message: 'Hi', history: [] }, cookie);
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({ error: 'Too many requests, try again later' });
    expect(mockGenerateReply).toHaveBeenCalledTimes(20);
  });
});
