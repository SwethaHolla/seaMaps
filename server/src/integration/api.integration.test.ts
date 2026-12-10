import request from 'supertest';
import { app } from '../app';
import { SESSION_COOKIE } from '../auth/cookies';
import { signSessionToken } from '../auth/jwt';
import { pool, query } from '../db/pool';

jest.mock('@google/genai', () => {
  const generateContent = jest.fn();
  return {
    GoogleGenAI: jest.fn().mockImplementation(() => ({ models: { generateContent } })),
    __generateContent: generateContent,
  };
});

const { __generateContent: mockGenerateContent } = jest.requireMock('@google/genai') as {
  __generateContent: jest.Mock;
};

const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'Password123';
const describeWithDatabase = process.env.TEST_DATABASE_URL ? describe : describe.skip;

let ipCounter = 0;
let emailCounter = 0;
let osmCounter = 0;

function nextIp(): string {
  ipCounter += 1;
  return `198.51.100.${(ipCounter % 200) + 1}`;
}

function signup(body: Record<string, unknown>, ip = nextIp()): request.Test {
  return request(app).post('/api/auth/signup').set('Origin', ORIGIN).set('X-Forwarded-For', ip).send(body);
}

function login(body: Record<string, unknown>, ip = nextIp()): request.Test {
  return request(app).post('/api/auth/login').set('Origin', ORIGIN).set('X-Forwarded-For', ip).send(body);
}

function setCookies(res: request.Response): string[] {
  return (res.headers['set-cookie'] as unknown as string[] | undefined) ?? [];
}

function sessionCookie(res: request.Response): string {
  return setCookies(res)[0]?.split(';')[0] ?? '';
}

async function truncateAll(): Promise<void> {
  await query(
    'TRUNCATE TABLE group_places, group_members, groups, places, users, ports RESTART IDENTITY CASCADE',
  );
}

async function insertPort(name = 'Test Port', lat = 0, lng = 0): Promise<number> {
  const { rows } = await query<{ id: number }>(
    'INSERT INTO ports (name, country, lat, lng) VALUES ($1, $2, $3, $4) RETURNING id',
    [name, 'Testland', lat, lng],
  );
  return rows[0].id;
}

async function insertPlace(
  portId: number,
  name: string,
  category: string,
  lat: number,
  lng: number,
): Promise<number> {
  osmCounter += 1;
  const { rows } = await query<{ id: number }>(
    `INSERT INTO places (osm_id, port_id, name, category, lat, lng)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id`,
    [String(osmCounter), portId, name, category, lat, lng],
  );
  return rows[0].id;
}

async function insertUser(
  name = 'Crew Member',
  nextPortId: number | null = null,
): Promise<{ id: number; cookie: string }> {
  emailCounter += 1;
  const { rows } = await query<{ id: number }>(
    `INSERT INTO users (email, password_hash, name, next_port_id)
     VALUES ($1, $2, $3, $4)
     RETURNING id`,
    [`integration${emailCounter}@example.com`, 'not-a-real-hash', name, nextPortId],
  );
  const id = rows[0].id;
  return { id, cookie: `${SESSION_COOKIE}=${signSessionToken(id, 'crew')}` };
}

async function createGroup(ownerCookie: string, portId: number, name = 'Crew Meetup'): Promise<number> {
  const res = await request(app)
    .post('/api/groups')
    .set('Cookie', ownerCookie)
    .set('Origin', ORIGIN)
    .send({ portId, name });
  expect(res.status).toBe(201);
  return res.body.group.id as number;
}

describeWithDatabase('API integration', () => {
  beforeEach(async () => {
    await truncateAll();
    mockGenerateContent.mockReset();
  });

  afterAll(async () => {
    await pool.end();
  });

  describe('auth', () => {
    it('signs up a user and sets an httpOnly session cookie', async () => {
      const res = await signup({ email: 'crew@example.com', password: PASSWORD, name: 'Crew' });

      expect(res.status).toBe(201);
      expect(res.body.user).toMatchObject({ email: 'crew@example.com', name: 'Crew' });
      expect(res.body.user.password_hash).toBeUndefined();
      expect(setCookies(res)[0]).toContain('HttpOnly');
      expect(sessionCookie(res)).toContain(`${SESSION_COOKIE}=`);
    });

    it('rejects a duplicate email with 409', async () => {
      const body = { email: 'dupe@example.com', password: PASSWORD, name: 'Dupe' };
      await signup(body);

      const res = await signup(body);

      expect(res.status).toBe(409);
      expect(res.body.error).toBe('Email already registered');
    });

    it('rejects a wrong password with 401', async () => {
      await signup({ email: 'login@example.com', password: PASSWORD, name: 'Login' });

      const res = await login({ email: 'login@example.com', password: 'WrongPass1' });

      expect(res.status).toBe(401);
      expect(res.body.error).toBe('Invalid email or password');
    });

    it('rejects a protected route without a cookie', async () => {
      const res = await request(app).get('/api/me');

      expect(res.status).toBe(401);
      expect(res.body.error).toBe('Authentication required');
    });

    it('clears the cookie on logout', async () => {
      const signedUp = await signup({ email: 'logout@example.com', password: PASSWORD, name: 'Logout' });
      expect(setCookies(signedUp)[0]).toContain('HttpOnly');

      const res = await request(app)
        .post('/api/auth/logout')
        .set('Origin', ORIGIN)
        .set('Cookie', sessionCookie(signedUp));

      expect(res.status).toBe(204);
      const cleared = setCookies(res)[0] ?? '';
      expect(cleared).toContain(`${SESSION_COOKIE}=;`);
      expect(cleared).toContain('Expires=Thu, 01 Jan 1970');
    });

    it('rejects a state-changing request from a foreign origin', async () => {
      const res = await request(app)
        .post('/api/auth/signup')
        .set('Origin', 'https://evil.example')
        .set('X-Forwarded-For', nextIp())
        .send({ email: 'csrf@example.com', password: PASSWORD, name: 'CSRF' });

      expect(res.status).toBe(403);
      expect(res.body).toEqual({ error: 'Invalid origin' });
    });
  });

  describe('groups', () => {
    it('creates a group with the creator as owner and first member', async () => {
      const portId = await insertPort();
      const owner = await insertUser('Owner');

      const groupId = await createGroup(owner.cookie, portId);

      const group = await query<{ owner_id: number }>('SELECT owner_id FROM groups WHERE id = $1', [
        groupId,
      ]);
      expect(group.rows[0].owner_id).toBe(owner.id);

      const members = await query<{ user_id: number }>(
        'SELECT user_id FROM group_members WHERE group_id = $1',
        [groupId],
      );
      expect(members.rows).toEqual([{ user_id: owner.id }]);
    });

    it('lets another user join', async () => {
      const portId = await insertPort();
      const owner = await insertUser('Owner');
      const joiner = await insertUser('Joiner');
      const groupId = await createGroup(owner.cookie, portId);

      const res = await request(app)
        .post(`/api/groups/${groupId}/members`)
        .set('Cookie', joiner.cookie)
        .set('Origin', ORIGIN)
        .send({});

      expect(res.status).toBe(204);
      const count = await query<{ count: number }>(
        'SELECT COUNT(*)::int AS count FROM group_members WHERE group_id = $1',
        [groupId],
      );
      expect(count.rows[0].count).toBe(2);
    });

    it('forbids a non-owner from patching', async () => {
      const portId = await insertPort();
      const owner = await insertUser('Owner');
      const other = await insertUser('Other');
      const groupId = await createGroup(owner.cookie, portId);

      const res = await request(app)
        .patch(`/api/groups/${groupId}`)
        .set('Cookie', other.cookie)
        .set('Origin', ORIGIN)
        .send({ name: 'Hijacked' });

      expect(res.status).toBe(403);
      expect(res.body.error).toBe('Forbidden');
    });

    it('lets the owner delete the group', async () => {
      const portId = await insertPort();
      const owner = await insertUser('Owner');
      const groupId = await createGroup(owner.cookie, portId);

      const res = await request(app)
        .delete(`/api/groups/${groupId}`)
        .set('Cookie', owner.cookie)
        .set('Origin', ORIGIN);

      expect(res.status).toBe(204);
      const rows = await query('SELECT id FROM groups WHERE id = $1', [groupId]);
      expect(rows.rows).toHaveLength(0);
    });

    it('returns group detail with members and planned places', async () => {
      const portId = await insertPort();
      const owner = await insertUser('Owner');
      const viewer = await insertUser('Viewer');
      const placeId = await insertPlace(portId, 'Near Cafe', 'cafe', 0.01, 0);
      const groupId = await createGroup(owner.cookie, portId);

      await request(app)
        .post(`/api/groups/${groupId}/places`)
        .set('Cookie', owner.cookie)
        .set('Origin', ORIGIN)
        .send({ placeId });

      const res = await request(app)
        .get(`/api/groups/${groupId}`)
        .set('Cookie', viewer.cookie);

      expect(res.status).toBe(200);
      expect(res.body.group).toMatchObject({
        id: groupId,
        name: 'Crew Meetup',
        member_count: 1,
        is_member: false,
      });
      expect(res.body.members).toEqual([
        { id: owner.id, name: 'Owner', vessel: null },
      ]);
      expect(res.body.places.map((place: { id: number }) => place.id)).toEqual([placeId]);
    });

    it('lets a member leave but not the owner', async () => {
      const portId = await insertPort();
      const owner = await insertUser('Owner');
      const joiner = await insertUser('Joiner');
      const groupId = await createGroup(owner.cookie, portId);

      await request(app)
        .post(`/api/groups/${groupId}/members`)
        .set('Cookie', joiner.cookie)
        .set('Origin', ORIGIN)
        .send({});

      const left = await request(app)
        .delete(`/api/groups/${groupId}/members`)
        .set('Cookie', joiner.cookie)
        .set('Origin', ORIGIN);
      expect(left.status).toBe(204);

      const ownerLeft = await request(app)
        .delete(`/api/groups/${groupId}/members`)
        .set('Cookie', owner.cookie)
        .set('Origin', ORIGIN);
      expect(ownerLeft.status).toBe(403);
      expect(ownerLeft.body.error).toBe('Owner cannot leave the group');
    });
  });

  describe('places', () => {
    it('returns places sorted by distance from the port', async () => {
      const portId = await insertPort('Distance Port', 0, 0);
      await insertPlace(portId, 'Far', 'cafe', 0.03, 0);
      await insertPlace(portId, 'Near', 'cafe', 0.01, 0);
      await insertPlace(portId, 'Middle', 'restaurant', 0.02, 0);
      const user = await insertUser();

      const res = await request(app).get(`/api/places?portId=${portId}`).set('Cookie', user.cookie);

      expect(res.status).toBe(200);
      expect(res.body.places.map((place: { name: string }) => place.name)).toEqual([
        'Near',
        'Middle',
        'Far',
      ]);
      const distances = res.body.places.map((place: { distance_km: number }) => place.distance_km);
      expect(distances).toEqual([...distances].sort((a: number, b: number) => a - b));
    });

    it('accepts limit=200 and rejects a limit above the cap', async () => {
      const portId = await insertPort('Limit Port', 0, 0);
      await insertPlace(portId, 'Only Place', 'cafe', 0.01, 0);
      const user = await insertUser();

      const ok = await request(app)
        .get(`/api/places?portId=${portId}&limit=200`)
        .set('Cookie', user.cookie);
      expect(ok.status).toBe(200);
      expect(ok.body.places).toHaveLength(1);

      const tooBig = await request(app)
        .get(`/api/places?portId=${portId}&limit=500`)
        .set('Cookie', user.cookie);
      expect(tooBig.status).toBe(400);
      expect(tooBig.body.fields).toHaveProperty('limit');
    });
  });

  describe('chat', () => {
    async function chatSetup(): Promise<{ cookie: string; nearId: number; farId: number }> {
      const portId = await insertPort('Chat Port', 0, 0);
      const nearId = await insertPlace(portId, 'Near Cafe', 'cafe', 0.01, 0);
      const farId = await insertPlace(portId, 'Far Bar', 'bar', 0.02, 0);
      const user = await insertUser('Chatter', portId);
      return { cookie: user.cookie, nearId, farId };
    }

    it('returns only listed places that the reply references', async () => {
      const { cookie, nearId, farId } = await chatSetup();
      mockGenerateContent.mockResolvedValueOnce({ text: 'Try [#2]. [#99] is unknown.' });

      const res = await request(app)
        .post('/api/chat')
        .set('Cookie', cookie)
        .set('Origin', ORIGIN)
        .send({ message: 'Where can I eat?', history: [] });

      expect(res.status).toBe(200);
      expect(res.body.reply).toContain('Far Bar');
      expect(res.body.reply).not.toContain('[#');
      expect(res.body.places).toEqual([{ id: farId, name: 'Far Bar', category: 'bar' }]);
      expect(res.body.places.map((place: { id: number }) => place.id)).not.toContain(nearId);

      const request_ = mockGenerateContent.mock.calls[0][0] as {
        config: { systemInstruction: string };
      };
      expect(request_.config.systemInstruction).toContain('Numbered places');
      expect(request_.config.systemInstruction).toContain('Near Cafe');
      expect(request_.config.systemInstruction).toContain('Far Bar');
    });

    it('turns Gemini quota errors into 503', async () => {
      const { cookie } = await chatSetup();
      mockGenerateContent.mockRejectedValueOnce(new Error('429 RESOURCE_EXHAUSTED: quota exceeded'));

      const res = await request(app)
        .post('/api/chat')
        .set('Cookie', cookie)
        .set('Origin', ORIGIN)
        .send({ message: 'Where can I eat?', history: [] });

      expect(res.status).toBe(503);
      expect(res.body).toEqual({ error: 'Assistant unavailable, try again later' });
    });
  });
});
