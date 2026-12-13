import request from 'supertest';
import { app } from '../app';
import { SESSION_COOKIE } from '../auth/cookies';
import { signSessionToken } from '../auth/jwt';
import { pool, query } from '../db/pool';
import { persistReport } from '../jobs/aisSync';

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
    'TRUNCATE TABLE messages, group_places, group_members, groups, places, users, ports, vessels, port_aliases, port_vessels RESTART IDENTITY CASCADE',
  );
}

async function insertPort(
  name = 'Test Port',
  lat = 0,
  lng = 0,
  timezone = 'UTC',
): Promise<number> {
  const { rows } = await query<{ id: number }>(
    'INSERT INTO ports (name, country, lat, lng, timezone) VALUES ($1, $2, $3, $4, $5) RETURNING id',
    [name, 'Testland', lat, lng, timezone],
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

async function joinGroup(groupId: number, cookie: string): Promise<void> {
  const res = await request(app)
    .post(`/api/groups/${groupId}/members`)
    .set('Cookie', cookie)
    .set('Origin', ORIGIN)
    .send({});
  expect(res.status).toBe(204);
}

async function insertMessage(groupId: number, senderId: number, body: string): Promise<number> {
  const { rows } = await query<{ id: number }>(
    'INSERT INTO messages (group_id, sender_id, body) VALUES ($1, $2, $3) RETURNING id::int AS id',
    [groupId, senderId, body],
  );
  return rows[0].id;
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

  describe('group chat', () => {
    async function chatGroup(): Promise<{
      owner: { id: number; cookie: string };
      groupId: number;
    }> {
      const portId = await insertPort('Chat Port', 0, 0, 'Europe/Amsterdam');
      const owner = await insertUser('Owner');
      const groupId = await createGroup(owner.cookie, portId);
      return { owner, groupId };
    }

    it('forbids a non-member on all three chat routes', async () => {
      const { groupId } = await chatGroup();
      const outsider = await insertUser('Outsider');

      const list = await request(app)
        .get(`/api/groups/${groupId}/messages`)
        .set('Cookie', outsider.cookie);
      expect(list.status).toBe(403);

      const send = await request(app)
        .post(`/api/groups/${groupId}/messages`)
        .set('Cookie', outsider.cookie)
        .set('Origin', ORIGIN)
        .send({ body: 'sneaking in' });
      expect(send.status).toBe(403);

      const read = await request(app)
        .post(`/api/groups/${groupId}/read`)
        .set('Cookie', outsider.cookie)
        .set('Origin', ORIGIN)
        .send({ lastMessageId: 1 });
      expect(read.status).toBe(403);
    });

    it('pages newer messages with after and older ones with before', async () => {
      const { owner, groupId } = await chatGroup();
      for (let i = 1; i <= 60; i += 1) {
        await insertMessage(groupId, owner.id, `message ${i}`);
      }

      const newest = await request(app)
        .get(`/api/groups/${groupId}/messages`)
        .set('Cookie', owner.cookie);
      expect(newest.status).toBe(200);
      expect(newest.body.messages).toHaveLength(50);
      expect(newest.body.messages[0].id).toBe(11);
      expect(newest.body.messages[49].id).toBe(60);
      expect(newest.body.hasMore).toBe(true);
      expect(newest.body.readers[0]).toMatchObject({
        userId: owner.id,
        name: 'Owner',
        lastReadMessageId: null,
      });

      const older = await request(app)
        .get(`/api/groups/${groupId}/messages?before=11`)
        .set('Cookie', owner.cookie);
      expect(older.status).toBe(200);
      expect(older.body.messages.map((m: { id: number }) => m.id)).toEqual([
        1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
      ]);
      expect(older.body.hasMore).toBe(false);

      const newer = await request(app)
        .get(`/api/groups/${groupId}/messages?after=5`)
        .set('Cookie', owner.cookie);
      expect(newer.status).toBe(200);
      expect(newer.body.messages[0].id).toBe(6);
      expect(newer.body.messages[49].id).toBe(55);
      expect(newer.body.hasMore).toBe(true);
    });

    it('counts unread messages after the marker, excluding your own', async () => {
      const { owner, groupId } = await chatGroup();
      const joiner = await insertUser('Joiner');
      await joinGroup(groupId, joiner.cookie);

      await insertMessage(groupId, owner.id, 'owner one');
      await insertMessage(groupId, joiner.id, 'joiner one');
      const marker = await insertMessage(groupId, joiner.id, 'joiner two');
      await insertMessage(groupId, owner.id, 'owner two');
      const longBody = 'x'.repeat(120);
      await insertMessage(groupId, joiner.id, longBody);

      await query(
        'UPDATE group_members SET last_read_message_id = $1 WHERE group_id = $2 AND user_id = $3',
        [marker, groupId, owner.id],
      );

      const res = await request(app).get('/api/me/groups').set('Cookie', owner.cookie);

      expect(res.status).toBe(200);
      const groups = res.body.groups as Array<{
        id: number;
        lastMessage: { senderName: string; body: string } | null;
      }>;
      const group = groups.find((g) => g.id === groupId);
      expect(group).toMatchObject({
        id: groupId,
        portName: 'Chat Port',
        portTimezone: 'Europe/Amsterdam',
        memberCount: 2,
        unreadCount: 1,
      });
      const lastMessage = group?.lastMessage;
      expect(lastMessage?.senderName).toBe('Joiner');
      expect(lastMessage?.body).toHaveLength(80);
    });

    it('never moves the read marker backwards', async () => {
      const { owner, groupId } = await chatGroup();
      const first = await insertMessage(groupId, owner.id, 'one');
      await insertMessage(groupId, owner.id, 'two');
      const third = await insertMessage(groupId, owner.id, 'three');

      const advance = await request(app)
        .post(`/api/groups/${groupId}/read`)
        .set('Cookie', owner.cookie)
        .set('Origin', ORIGIN)
        .send({ lastMessageId: third });
      expect(advance.status).toBe(204);

      const backwards = await request(app)
        .post(`/api/groups/${groupId}/read`)
        .set('Cookie', owner.cookie)
        .set('Origin', ORIGIN)
        .send({ lastMessageId: first });
      expect(backwards.status).toBe(204);

      const { rows } = await query<{ marker: number }>(
        'SELECT last_read_message_id::int AS marker FROM group_members WHERE group_id = $1 AND user_id = $2',
        [groupId, owner.id],
      );
      expect(rows[0].marker).toBe(third);
    });

    it('sends a trimmed message and rejects a body over 1000 characters', async () => {
      const { owner, groupId } = await chatGroup();

      const ok = await request(app)
        .post(`/api/groups/${groupId}/messages`)
        .set('Cookie', owner.cookie)
        .set('Origin', ORIGIN)
        .send({ body: '  hello crew  ' });
      expect(ok.status).toBe(201);
      expect(ok.body.message).toMatchObject({ senderId: owner.id, body: 'hello crew' });

      const tooLong = await request(app)
        .post(`/api/groups/${groupId}/messages`)
        .set('Cookie', owner.cookie)
        .set('Origin', ORIGIN)
        .send({ body: 'a'.repeat(1001) });
      expect(tooLong.status).toBe(400);
      expect(tooLong.body.fields).toHaveProperty('body');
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

  describe('next port from AIS', () => {
    async function insertAisUser(
      email: string,
      options: { nextPortId?: number | null; vesselMmsi?: string | null } = {},
    ): Promise<{ id: number; cookie: string }> {
      const { rows } = await query<{ id: number }>(
        `INSERT INTO users (email, password_hash, name, next_port_id, vessel_mmsi)
         VALUES ($1, 'not-a-real-hash', 'AIS Crew', $2, $3)
         RETURNING id`,
        [email, options.nextPortId ?? null, options.vesselMmsi ?? null],
      );
      const id = rows[0].id;
      return { id, cookie: `${SESSION_COOKIE}=${signSessionToken(id, 'crew')}` };
    }

    async function insertVessel(
      mmsi: string,
      matchedPortId: number | null,
      destination: string | null,
      updatedHoursAgo: number,
    ): Promise<void> {
      await query(
        `INSERT INTO vessels (mmsi, name, ais_destination_raw, matched_port_id, ais_updated_at)
         VALUES ($1, 'Test Vessel', $2, $3, now() - ($4 || ' hours')::interval)`,
        [mmsi, destination, matchedPortId, updatedHoursAgo],
      );
    }

    async function effectivePort(cookie: string): Promise<number | null> {
      const res = await request(app).get('/api/me').set('Cookie', cookie);
      expect(res.status).toBe(200);
      return res.body.user.nextPortId as number | null;
    }

    it('registers a vessel when a crew member saves their MMSI', async () => {
      const user = await insertAisUser('mmsi@example.com');

      const res = await request(app)
        .patch('/api/me')
        .set('Cookie', user.cookie)
        .set('Origin', ORIGIN)
        .send({ vesselMmsi: '987654321' });

      expect(res.status).toBe(200);
      expect(res.body.user.vesselMmsi).toBe('987654321');

      const vessel = await query('SELECT mmsi FROM vessels WHERE mmsi = $1', ['987654321']);
      expect(vessel.rows).toHaveLength(1);

      const stored = await query<{ vessel_mmsi: string | null }>(
        'SELECT vessel_mmsi FROM users WHERE id = $1',
        [user.id],
      );
      expect(stored.rows[0].vessel_mmsi).toBe('987654321');
    });

    it('returns the last known ship position for the map tracker', async () => {
      await insertVessel('123456789', null, 'NLRTM', 1);
      await query(
        `UPDATE vessels
         SET last_lat = 51.9, last_lng = 4.4, last_sog = 12.4, last_cog = 86.7,
             last_heading = 87, position_updated_at = now()
         WHERE mmsi = $1`,
        ['123456789'],
      );
      const user = await insertAisUser('tracker@example.com', { vesselMmsi: '123456789' });

      const res = await request(app).get('/api/me/ship').set('Cookie', user.cookie);

      expect(res.status).toBe(200);
      expect(res.body.ship).toMatchObject({
        mmsi: '123456789',
        lat: 51.9,
        lng: 4.4,
        sog: 12.4,
        cog: 86.7,
        heading: 87,
      });
      expect(typeof res.body.ship.updatedAt).toBe('string');
    });

    it('falls back to Rotterdam for the demo user', async () => {
      const rotterdam = await insertPort('Rotterdam');
      const demo = await insertAisUser('demo@seamaps.app');

      expect(await effectivePort(demo.cookie)).toBe(rotterdam);
    });

    it('uses a fresh AIS matched port when there is no manual override', async () => {
      const rotterdam = await insertPort('Rotterdam');
      const hamburg = await insertPort('Hamburg', 53.5, 9.9);
      await insertVessel('123456789', hamburg, 'DEHAM', 1);
      const user = await insertAisUser('ais@example.com', { vesselMmsi: '123456789' });

      expect(await effectivePort(user.cookie)).toBe(hamburg);
      expect(await effectivePort(user.cookie)).not.toBe(rotterdam);
    });

    it('ignores AIS data older than 72 hours', async () => {
      const hamburg = await insertPort('Hamburg', 53.5, 9.9);
      await insertVessel('123456789', hamburg, 'DEHAM', 73);
      const user = await insertAisUser('stale@example.com', { vesselMmsi: '123456789' });

      expect(await effectivePort(user.cookie)).toBeNull();
    });

    it('lets a manual override win over AIS, then clears it when AIS changes', async () => {
      const rotterdam = await insertPort('Rotterdam');
      const hamburg = await insertPort('Hamburg', 53.5, 9.9);
      await insertVessel('123456789', rotterdam, 'NLRTM', 1);
      const user = await insertAisUser('override@example.com', { vesselMmsi: '123456789' });

      const patched = await request(app)
        .patch('/api/me')
        .set('Cookie', user.cookie)
        .set('Origin', ORIGIN)
        .send({ nextPortId: hamburg });

      expect(patched.status).toBe(200);
      expect(patched.body.user.nextPortId).toBe(hamburg);

      const stored = await query<{ override_destination_raw: string | null }>(
        'SELECT override_destination_raw FROM users WHERE id = $1',
        [user.id],
      );
      expect(stored.rows[0].override_destination_raw).toBe('NLRTM');

      await persistReport(pool, {
        mmsi: '123456789',
        name: 'Test Vessel',
        destination: 'DEHAM',
        matchedPortId: rotterdam,
        eta: null,
      });

      const afterChange = await query<{ next_port_id: number | null }>(
        'SELECT next_port_id FROM users WHERE id = $1',
        [user.id],
      );
      expect(afterChange.rows[0].next_port_id).toBeNull();
      expect(await effectivePort(user.cookie)).toBe(rotterdam);
    });
  });
});
