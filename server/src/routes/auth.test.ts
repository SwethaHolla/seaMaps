import bcrypt from 'bcrypt';
import express from 'express';
import request from 'supertest';
import { app } from '../app';
import type { UserRole, UserRow } from '../db/types';
import { query } from '../db/pool';
import { signSessionToken } from '../auth/jwt';
import { requireRole } from '../middleware/require-role';

jest.mock('../db/pool', () => ({ query: jest.fn() }));

const mockQuery = query as unknown as jest.Mock;
const ORIGIN = 'http://localhost:5173';

let ipCounter = 0;

function nextIp(): string {
  ipCounter += 1;
  return `198.51.100.${(ipCounter % 200) + 1}`;
}

function makeUser(overrides: Partial<UserRow> = {}): UserRow {
  return {
    id: 7,
    email: 'demo@seamaps.app',
    password_hash: 'unused',
    name: 'Demo Crew',
    vessel: null,
    role: 'crew',
    next_port_id: null,
    vessel_mmsi: null,
    override_destination_raw: null,
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

function firstCookie(res: request.Response): string {
  const cookies = res.headers['set-cookie'] as unknown as string[] | undefined;
  return cookies && cookies.length > 0 ? cookies[0] : '';
}

function post(path: string, body?: unknown, ip = nextIp()): request.Test {
  const req = request(app).post(path).set('Origin', ORIGIN).set('X-Forwarded-For', ip);
  return body === undefined ? req : req.send(body as object);
}

beforeEach(() => {
  mockQuery.mockReset();
});

describe('POST /api/auth/signup', () => {
  it('creates a user, sets the session cookie and hides the password hash', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [makeUser()] });

    const res = await post('/api/auth/signup', {
      email: 'demo@seamaps.app',
      password: 'seamaps123',
      name: 'Demo Crew',
    });

    expect(res.status).toBe(201);
    expect(res.body.user).toEqual({
      id: 7,
      email: 'demo@seamaps.app',
      name: 'Demo Crew',
      vessel: null,
      vesselMmsi: null,
      role: 'crew',
      nextPortId: null,
      createdAt: expect.any(String),
    });
    expect(res.body.user.password_hash).toBeUndefined();
    expect(res.body.token).toBeUndefined();

    const cookie = firstCookie(res);
    expect(cookie).toContain('seamaps_session=');
    expect(cookie).toContain('HttpOnly');
  });

  it('rejects weak or malformed input with field errors', async () => {
    const res = await post('/api/auth/signup', {
      email: 'not-an-email',
      password: 'short',
      name: '',
    });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid input');
    expect(res.body.fields).toHaveProperty('email');
    expect(res.body.fields).toHaveProperty('password');
    expect(res.body.fields).toHaveProperty('name');
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('rejects a password that equals the email', async () => {
    const res = await post('/api/auth/signup', {
      email: 'abc12345@example.com',
      password: 'abc12345@example.com',
      name: 'Twin',
    });

    expect(res.status).toBe(400);
    expect(res.body.fields).toHaveProperty('password');
  });

  it('returns 409 for a duplicate email', async () => {
    mockQuery.mockRejectedValueOnce(Object.assign(new Error('duplicate'), { code: '23505' }));

    const res = await post('/api/auth/signup', {
      email: 'demo@seamaps.app',
      password: 'seamaps123',
      name: 'Demo Crew',
    });

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('Email already registered');
  });
});

describe('POST /api/auth/login', () => {
  it('logs in with valid credentials and sets the cookie', async () => {
    const passwordHash = await bcrypt.hash('seamaps123', 4);
    mockQuery.mockResolvedValueOnce({ rows: [makeUser({ password_hash: passwordHash })] });

    const res = await post('/api/auth/login', { email: 'demo@seamaps.app', password: 'seamaps123' });

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe('demo@seamaps.app');
    expect(res.body.user.password_hash).toBeUndefined();
    expect(res.body.token).toBeUndefined();
    expect(firstCookie(res)).toContain('seamaps_session=');
  });

  it('returns the same 401 for an unknown email and a wrong password', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    const unknown = await post('/api/auth/login', {
      email: 'nobody@seamaps.app',
      password: 'seamaps123',
    });

    const passwordHash = await bcrypt.hash('different123', 4);
    mockQuery.mockResolvedValueOnce({ rows: [makeUser({ password_hash: passwordHash })] });
    const wrong = await post('/api/auth/login', {
      email: 'demo@seamaps.app',
      password: 'seamaps123',
    });

    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body.error).toBe('Invalid email or password');
    expect(wrong.body.error).toBe(unknown.body.error);
  });
});

describe('POST /api/auth/logout', () => {
  it('clears the session cookie and returns 204', async () => {
    const res = await post('/api/auth/logout');

    expect(res.status).toBe(204);
    expect(firstCookie(res)).toContain('seamaps_session=;');
  });
});

describe('CORS', () => {
  it('allows the configured client origin with credentials', async () => {
    const res = await request(app).get('/api/health').set('Origin', ORIGIN);

    expect(res.headers['access-control-allow-origin']).toBe(ORIGIN);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('handles the preflight for PATCH /api/me', async () => {
    const res = await request(app)
      .options('/api/me')
      .set('Origin', ORIGIN)
      .set('Access-Control-Request-Method', 'PATCH')
      .set('Access-Control-Request-Headers', 'content-type');

    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe(ORIGIN);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
    expect(res.headers['access-control-allow-methods']).toContain('PATCH');
  });
});

describe('CSRF guard', () => {
  it('rejects state-changing requests without a matching Origin', async () => {
    const missing = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', nextIp())
      .send({ email: 'demo@seamaps.app', password: 'seamaps123' });

    const wrong = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'http://evil.example')
      .set('X-Forwarded-For', nextIp())
      .send({ email: 'demo@seamaps.app', password: 'seamaps123' });

    expect(missing.status).toBe(403);
    expect(wrong.status).toBe(403);
  });

  it('rejects non-JSON bodies', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', ORIGIN)
      .set('X-Forwarded-For', nextIp())
      .set('Content-Type', 'text/plain')
      .send('hello');

    expect(res.status).toBe(415);
  });
});

describe('GET /api/me', () => {
  it('requires authentication', async () => {
    const res = await request(app).get('/api/me').set('X-Forwarded-For', nextIp());
    expect(res.status).toBe(401);
  });

  it('returns the current user without the password hash', async () => {
    const token = signSessionToken(7, 'crew');
    mockQuery.mockResolvedValueOnce({ rows: [makeUser({ next_port_id: 1 })] });
    mockQuery.mockResolvedValueOnce({ rows: [{ port_id: 1 }] });

    const res = await request(app)
      .get('/api/me')
      .set('X-Forwarded-For', nextIp())
      .set('Cookie', `seamaps_session=${token}`);

    expect(res.status).toBe(200);
    expect(res.body.user.nextPortId).toBe(1);
    expect(res.body.user.password_hash).toBeUndefined();
  });
});

describe('GET /api/me/ship', () => {
  it('returns the last known ship position', async () => {
    const token = signSessionToken(7, 'crew');
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          mmsi: '123456789',
          name: 'MV Horizon',
          lat: 51.92,
          lng: 4.48,
          sog: 12.4,
          cog: 86.7,
          heading: 87,
          updated_at: new Date('2026-01-01T00:00:00.000Z'),
        },
      ],
    });

    const res = await request(app)
      .get('/api/me/ship')
      .set('X-Forwarded-For', nextIp())
      .set('Cookie', `seamaps_session=${token}`);

    expect(res.status).toBe(200);
    expect(res.body.ship).toMatchObject({
      mmsi: '123456789',
      name: 'MV Horizon',
      lat: 51.92,
      lng: 4.48,
      sog: 12.4,
      cog: 86.7,
      heading: 87,
    });
  });

  it('returns null when the ship has no known position', async () => {
    const token = signSessionToken(7, 'crew');
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const res = await request(app)
      .get('/api/me/ship')
      .set('X-Forwarded-For', nextIp())
      .set('Cookie', `seamaps_session=${token}`);

    expect(res.status).toBe(200);
    expect(res.body.ship).toBeNull();
  });
});

describe('PATCH /api/me', () => {
  it('updates the profile name', async () => {
    const token = signSessionToken(7, 'crew');
    mockQuery.mockResolvedValueOnce({ rows: [makeUser({ name: 'New Name' })] });
    mockQuery.mockResolvedValueOnce({ rows: [{ port_id: null }] });

    const res = await request(app)
      .patch('/api/me')
      .set('Origin', ORIGIN)
      .set('X-Forwarded-For', nextIp())
      .set('Cookie', `seamaps_session=${token}`)
      .send({ name: 'New Name' });

    expect(res.status).toBe(200);
    expect(res.body.user.name).toBe('New Name');
  });

  it('rejects an unknown nextPortId', async () => {
    const token = signSessionToken(7, 'crew');
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const res = await request(app)
      .patch('/api/me')
      .set('Origin', ORIGIN)
      .set('X-Forwarded-For', nextIp())
      .set('Cookie', `seamaps_session=${token}`)
      .send({ nextPortId: 999 });

    expect(res.status).toBe(400);
    expect(res.body.fields).toHaveProperty('nextPortId');
  });

  it('sets a valid nextPortId', async () => {
    const token = signSessionToken(7, 'crew');
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 1 }] });
    mockQuery.mockResolvedValueOnce({ rows: [makeUser({ next_port_id: 1 })] });
    mockQuery.mockResolvedValueOnce({ rows: [{ port_id: 1 }] });

    const res = await request(app)
      .patch('/api/me')
      .set('Origin', ORIGIN)
      .set('X-Forwarded-For', nextIp())
      .set('Cookie', `seamaps_session=${token}`)
      .send({ nextPortId: 1 });

    expect(res.status).toBe(200);
    expect(res.body.user.nextPortId).toBe(1);
  });

  it('registers a vessel and saves the MMSI', async () => {
    const token = signSessionToken(7, 'crew');
    mockQuery.mockResolvedValueOnce({ rows: [] });
    mockQuery.mockResolvedValueOnce({ rows: [makeUser({ vessel_mmsi: '123456789' })] });
    mockQuery.mockResolvedValueOnce({ rows: [{ port_id: null }] });

    const res = await request(app)
      .patch('/api/me')
      .set('Origin', ORIGIN)
      .set('X-Forwarded-For', nextIp())
      .set('Cookie', `seamaps_session=${token}`)
      .send({ vesselMmsi: '123456789' });

    expect(res.status).toBe(200);
    expect(res.body.user.vesselMmsi).toBe('123456789');
    expect(mockQuery).toHaveBeenCalledTimes(3);
    expect(String(mockQuery.mock.calls[0][0])).toContain('INSERT INTO vessels');
  });

  it('rejects an MMSI that is not nine digits', async () => {
    const token = signSessionToken(7, 'crew');

    const res = await request(app)
      .patch('/api/me')
      .set('Origin', ORIGIN)
      .set('X-Forwarded-For', nextIp())
      .set('Cookie', `seamaps_session=${token}`)
      .send({ vesselMmsi: '12345' });

    expect(res.status).toBe(400);
    expect(res.body.fields).toHaveProperty('vesselMmsi');
    expect(mockQuery).not.toHaveBeenCalled();
  });
});

describe('requireRole', () => {
  function roleApp() {
    const testApp = express();
    testApp.get(
      '/admin',
      (req, _res, next) => {
        req.user = { id: 1, role: req.get('x-role') as UserRole };
        next();
      },
      requireRole('admin'),
      (_req, res) => {
        res.json({ ok: true });
      },
    );
    return testApp;
  }

  it('allows the matching role', async () => {
    const res = await request(roleApp()).get('/admin').set('x-role', 'admin');
    expect(res.status).toBe(200);
  });

  it('forbids a different role', async () => {
    const res = await request(roleApp()).get('/admin').set('x-role', 'crew');
    expect(res.status).toBe(403);
  });
});

describe('auth rate limiting', () => {
  it('allows 10 requests per IP and then returns 429', async () => {
    const ip = '203.0.113.9';
    mockQuery.mockResolvedValue({ rows: [] });

    const statuses: number[] = [];
    for (let i = 0; i < 11; i += 1) {
      const res = await post('/api/auth/login', { email: 'demo@seamaps.app', password: 'seamaps123' }, ip);
      statuses.push(res.status);
    }

    expect(statuses.slice(0, 10).every((status) => status === 401)).toBe(true);
    expect(statuses[10]).toBe(429);
  });
});
