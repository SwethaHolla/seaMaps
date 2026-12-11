import bcrypt from 'bcrypt';
import { fetchLatLngPlaces } from './seed-data/latlng';
import type { LatLngCategory } from './seed-data/latlng';
import { buildOverpassQuery, toSeedPlaces } from './seed-data/overpass';
import type { OverpassResponse, SeedPlace } from './seed-data/overpass';
import { PORT_ALIASES } from './seed-data/port-aliases';
import { PORTS } from './seed-data/ports';
import { pool, query } from './pool';

const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
const USER_AGENT = 'SeaMaps seed script (contact: admin@seamaps.app)';
const OVERPASS_REQUEST_TIMEOUT_MS = 60_000;
const RETRY_DELAY_MS = 5_000;
const PAUSE_BETWEEN_PORTS_MS = 2_000;
const REFRESH_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
const BCRYPT_COST = 12;

interface SeedUser {
  email: string;
  name: string;
  vessel: string;
}

const DEMO_VESSEL_LINKS = [
  { vessel: 'MV Horizon', emails: ['demo@seamaps.app', 'alex@seamaps.app'] },
  { vessel: 'MV Nordic Star', emails: ['priya@seamaps.app'] },
];

function demoMmsis(): string[] {
  return (process.env.DEMO_VESSEL_MMSIS ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter((value) => /^\d{9}$/.test(value));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestOverpass(overpassQuery: string): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OVERPASS_REQUEST_TIMEOUT_MS);
  try {
    return await fetch(OVERPASS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': USER_AGENT,
      },
      body: `data=${encodeURIComponent(overpassQuery)}`,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchOverpass(overpassQuery: string): Promise<OverpassResponse> {
  let response = await requestOverpass(overpassQuery);

  if (response.status === 429 || response.status === 504) {
    await sleep(RETRY_DELAY_MS);
    response = await requestOverpass(overpassQuery);
  }

  if (!response.ok) {
    throw new Error(`Overpass responded with HTTP ${response.status}`);
  }

  return (await response.json()) as OverpassResponse;
}

async function upsertPorts(): Promise<Map<string, number>> {
  const ids = new Map<string, number>();

  for (const port of PORTS) {
    const { rows } = await query<{ id: number }>('SELECT id FROM ports WHERE name = $1', [port.name]);

    if (rows.length > 0) {
      const id = rows[0].id;
      await query('UPDATE ports SET country = $2, lat = $3, lng = $4, timezone = $5 WHERE id = $1', [
        id,
        port.country,
        port.lat,
        port.lng,
        port.timezone,
      ]);
      ids.set(port.name, id);
    } else {
      const inserted = await query<{ id: number }>(
        'INSERT INTO ports (name, country, lat, lng, timezone) VALUES ($1, $2, $3, $4, $5) RETURNING id',
        [port.name, port.country, port.lat, port.lng, port.timezone],
      );
      ids.set(port.name, inserted.rows[0].id);
    }
  }

  return ids;
}

async function seedPortAliases(portIds: Map<string, number>): Promise<void> {
  for (const entry of PORT_ALIASES) {
    const portId = portIds.get(entry.portName);
    if (portId === undefined) {
      continue;
    }

    for (const raw of [entry.portName, ...entry.aliases]) {
      const alias = raw.trim().toUpperCase();
      await query(
        `INSERT INTO port_aliases (port_id, alias) VALUES ($1, $2)
         ON CONFLICT (alias) DO UPDATE SET port_id = EXCLUDED.port_id`,
        [portId, alias],
      );
    }
  }
}

async function seedDemoVessels(): Promise<void> {
  const mmsis = demoMmsis();
  if (mmsis.length === 0) {
    console.log('No DEMO_VESSEL_MMSIS configured; skipping demo vessel links.');
    return;
  }

  for (let index = 0; index < DEMO_VESSEL_LINKS.length && index < mmsis.length; index += 1) {
    const { vessel, emails } = DEMO_VESSEL_LINKS[index];
    const mmsi = mmsis[index];
    await query(
      `INSERT INTO vessels (mmsi, name) VALUES ($1, $2)
       ON CONFLICT (mmsi) DO UPDATE SET name = EXCLUDED.name`,
      [mmsi, vessel],
    );
    await query('UPDATE users SET vessel_mmsi = $1 WHERE email = ANY($2)', [mmsi, emails]);
    console.log(`Linked ${vessel} (${mmsi}) to ${emails.length} demo user(s).`);
  }
}

async function needsRefresh(portId: number): Promise<boolean> {
  const { rows } = await query<{ newest: Date | null }>(
    'SELECT max(fetched_at) AS newest FROM places WHERE port_id = $1',
    [portId],
  );
  const newest = rows[0].newest;
  if (!newest) {
    return true;
  }
  return Date.now() - newest.getTime() > REFRESH_AFTER_MS;
}

async function upsertPlaces(portId: number, places: SeedPlace[]): Promise<void> {
  for (const place of places) {
    await query(
      `INSERT INTO places (osm_id, port_id, name, category, lat, lng, address, opening_hours, fetched_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())
       ON CONFLICT (osm_id) DO UPDATE SET
         port_id = EXCLUDED.port_id,
         name = EXCLUDED.name,
         category = EXCLUDED.category,
         lat = EXCLUDED.lat,
         lng = EXCLUDED.lng,
         address = EXCLUDED.address,
         opening_hours = EXCLUDED.opening_hours,
         fetched_at = now()`,
      [
        place.osmId,
        portId,
        place.name,
        place.category,
        place.lat,
        place.lng,
        place.address,
        place.openingHours,
      ],
    );
  }
}

const LATLNG_CATEGORIES: LatLngCategory[] = ['restaurant', 'cafe'];

async function seedPlaces(portIds: Map<string, number>, latLngKey: string): Promise<void> {
  for (const port of PORTS) {
    const portId = portIds.get(port.name);
    if (portId === undefined) {
      continue;
    }

    if (!(await needsRefresh(portId))) {
      console.log(`Skipping ${port.name} (places fetched within the last 7 days).`);
      continue;
    }

    console.log(`Fetching places near ${port.name}...`);
    const places: SeedPlace[] = [];

    try {
      const data = await fetchOverpass(buildOverpassQuery(port.lat, port.lng));
      places.push(...toSeedPlaces(data.elements));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`  Failed to fetch Overpass places: ${message}`);
    }

    for (const category of LATLNG_CATEGORIES) {
      try {
        const fetched = await fetchLatLngPlaces(port.lat, port.lng, category, latLngKey);
        places.push(...fetched);
        console.log(`  Fetched ${fetched.length} ${category} places from LatLng.`);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`  Failed to fetch LatLng ${category} places: ${message}`);
      }
    }

    if (places.length > 0) {
      await upsertPlaces(portId, places);
      console.log(`  Upserted ${places.length} places.`);
    }

    await sleep(PAUSE_BETWEEN_PORTS_MS);
  }
}

function validateDemoPassword(password: string): void {
  if (password.length < 8 || password.length > 72) {
    throw new Error('DEMO_PASSWORD must be between 8 and 72 characters.');
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    throw new Error('DEMO_PASSWORD must contain at least one letter and one number.');
  }
}

async function upsertUser(
  user: SeedUser,
  passwordHash: string,
  nextPortId: number,
): Promise<number> {
  const { rows } = await query<{ id: number }>(
    `INSERT INTO users (email, password_hash, name, vessel, role, next_port_id)
     VALUES ($1, $2, $3, $4, 'crew', $5)
     ON CONFLICT (email) DO UPDATE SET
       password_hash = EXCLUDED.password_hash,
       name = EXCLUDED.name,
       vessel = EXCLUDED.vessel,
       next_port_id = EXCLUDED.next_port_id
     RETURNING id`,
    [user.email, passwordHash, user.name, user.vessel, nextPortId],
  );
  return rows[0].id;
}

async function upsertGroup(
  portId: number,
  ownerId: number,
  name: string,
  description: string,
  meetupAt: Date,
): Promise<number> {
  const existing = await query<{ id: number }>(
    'SELECT id FROM groups WHERE port_id = $1 AND owner_id = $2 AND name = $3',
    [portId, ownerId, name],
  );
  if (existing.rows.length > 0) {
    return existing.rows[0].id;
  }

  const { rows } = await query<{ id: number }>(
    `INSERT INTO groups (port_id, owner_id, name, description, meetup_at)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [portId, ownerId, name, description, meetupAt],
  );
  return rows[0].id;
}

async function addMember(groupId: number, userId: number): Promise<void> {
  await query('INSERT INTO group_members (group_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [
    groupId,
    userId,
  ]);
}

async function attachPlaces(groupId: number, placeIds: number[], addedBy: number): Promise<void> {
  for (const placeId of placeIds) {
    await query(
      'INSERT INTO group_places (group_id, place_id, added_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
      [groupId, placeId, addedBy],
    );
  }
}

function inDays(days: number): Date {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

type DemoSpeaker = 'demo' | 'alex' | 'priya';

interface DemoMessage {
  from: DemoSpeaker;
  body: string;
}

const CRAWL_MESSAGES: DemoMessage[] = [
  { from: 'demo', body: 'Café crawl this afternoon — who is in?' },
  { from: 'alex', body: 'Count me in. I finish watch at 14:00.' },
  { from: 'priya', body: 'Same here, I will join after the safety briefing.' },
  { from: 'demo', body: 'First stop is the little roastery near the old harbour.' },
  { from: 'alex', body: 'Perfect, I have been meaning to try their flat white.' },
  { from: 'priya', body: 'Can we keep one stop close to the tram line? My feet still hurt from last time.' },
  { from: 'demo', body: 'Sure, the third stop is a two-minute walk from the stop.' },
  { from: 'alex', body: 'I will bring the spare power bank in case we take lots of photos.' },
  { from: 'priya', body: 'Adding a bakery stop at the end would be dangerous for my diet.' },
  { from: 'demo', body: 'No promises. See everyone at the gangway at 14:15.' },
];

const MARKET_MESSAGES: DemoMessage[] = [
  { from: 'alex', body: 'Museum and market day tomorrow. Meetup at 10:00 by the gangway?' },
  { from: 'priya', body: 'Works for me. Which museum first?' },
  { from: 'alex', body: 'The maritime museum opens at 10:00 and is quiet in the morning.' },
  { from: 'demo', body: 'I would love to join but I am on duty until noon.' },
  { from: 'priya', body: 'We can do the market hall first and meet you for lunch.' },
  { from: 'alex', body: 'Good plan. There is a food stall row on the east side.' },
  { from: 'demo', body: 'Save me a spot, I will be there by 12:30.' },
  { from: 'priya', body: 'I will send a photo of the entrance so you can find us.' },
  { from: 'alex', body: 'Bring cash, some stalls do not take cards.' },
  { from: 'demo', body: 'Noted. See you tomorrow, crew.' },
];

async function groupHasMessages(groupId: number): Promise<boolean> {
  const { rows } = await query<{ present: number }>(
    'SELECT 1 AS present FROM messages WHERE group_id = $1 LIMIT 1',
    [groupId],
  );
  return rows.length > 0;
}

async function seedMessages(
  groupId: number,
  senderIds: Record<DemoSpeaker, number>,
  messages: DemoMessage[],
): Promise<void> {
  if (await groupHasMessages(groupId)) {
    console.log('  Skipping demo messages (group already has messages).');
    return;
  }
  for (const message of messages) {
    await query('INSERT INTO messages (group_id, sender_id, body) VALUES ($1, $2, $3)', [
      groupId,
      senderIds[message.from],
      message.body,
    ]);
  }
}

async function seedDemoData(portIds: Map<string, number>): Promise<void> {
  const demoPassword = process.env.DEMO_PASSWORD;
  if (!demoPassword) {
    throw new Error('DEMO_PASSWORD must be set to seed demo users.');
  }
  validateDemoPassword(demoPassword);

  const rotterdamId = portIds.get('Rotterdam');
  if (rotterdamId === undefined) {
    throw new Error('Rotterdam port is missing; cannot seed demo data.');
  }

  const passwordHash = await bcrypt.hash(demoPassword, BCRYPT_COST);

  const demoId = await upsertUser(
    { email: 'demo@seamaps.app', name: 'Demo Crew', vessel: 'MV Horizon' },
    passwordHash,
    rotterdamId,
  );
  const alexId = await upsertUser(
    { email: 'alex@seamaps.app', name: 'Alex Mensah', vessel: 'MV Horizon' },
    passwordHash,
    rotterdamId,
  );
  const priyaId = await upsertUser(
    { email: 'priya@seamaps.app', name: 'Priya Nair', vessel: 'MV Nordic Star' },
    passwordHash,
    rotterdamId,
  );

  await seedDemoVessels();

  const crawlId = await upsertGroup(
    rotterdamId,
    demoId,
    'Rotterdam Cafe Crawl',
    'Coffee, snacks and a wander around the port district.',
    inDays(2),
  );
  const marketId = await upsertGroup(
    rotterdamId,
    alexId,
    'Museum & Market Day',
    'Museums in the morning, market hall in the afternoon.',
    inDays(3),
  );

  await addMember(crawlId, demoId);
  await addMember(crawlId, alexId);
  await addMember(crawlId, priyaId);

  await addMember(marketId, alexId);
  await addMember(marketId, priyaId);
  await addMember(marketId, demoId);

  const { rows } = await query<{ id: number }>(
    'SELECT id FROM places WHERE port_id = $1 ORDER BY id LIMIT 6',
    [rotterdamId],
  );
  const placeIds = rows.map((row) => row.id);
  const featuredPlaces = placeIds.slice(0, 3);

  await attachPlaces(crawlId, featuredPlaces, demoId);
  await attachPlaces(marketId, featuredPlaces, alexId);

  const senderIds: Record<DemoSpeaker, number> = { demo: demoId, alex: alexId, priya: priyaId };
  await seedMessages(crawlId, senderIds, CRAWL_MESSAGES);
  await seedMessages(marketId, senderIds, MARKET_MESSAGES);
}

async function printPlaceCounts(): Promise<void> {
  const { rows } = await query<{ name: string; count: number }>(
    `SELECT p.name, COUNT(pl.id)::int AS count
     FROM ports p
     LEFT JOIN places pl ON pl.port_id = p.id
     GROUP BY p.id, p.name
     ORDER BY p.id`,
  );

  console.log('\nPlaces per port:');
  for (const row of rows) {
    console.log(`  ${row.name}: ${row.count}`);
  }
}

async function run(): Promise<void> {
  const latLngKey = process.env.LATLNG_API_KEY;
  if (!latLngKey) {
    throw new Error('LATLNG_API_KEY must be set to seed restaurants and cafes.');
  }

  const portIds = await upsertPorts();
  console.log(`Seeded ${portIds.size} ports.`);

  await seedPortAliases(portIds);
  await seedPlaces(portIds, latLngKey);
  await seedDemoData(portIds);
  await printPlaceCounts();
}

run()
  .catch((err) => {
    console.error('Seed failed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
