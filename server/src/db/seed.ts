import bcrypt from 'bcrypt';
import { pool, query } from './pool';
import { buildOverpassQuery, toSeedPlaces } from './seed-data/overpass';
import type { OverpassResponse, SeedPlace } from './seed-data/overpass';
import { PORTS } from './seed-data/ports';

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
      await query('UPDATE ports SET country = $2, lat = $3, lng = $4 WHERE id = $1', [
        id,
        port.country,
        port.lat,
        port.lng,
      ]);
      ids.set(port.name, id);
    } else {
      const inserted = await query<{ id: number }>(
        'INSERT INTO ports (name, country, lat, lng) VALUES ($1, $2, $3, $4) RETURNING id',
        [port.name, port.country, port.lat, port.lng],
      );
      ids.set(port.name, inserted.rows[0].id);
    }
  }

  return ids;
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

async function seedPlaces(portIds: Map<string, number>): Promise<void> {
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
    try {
      const data = await fetchOverpass(buildOverpassQuery(port.lat, port.lng));
      const places = toSeedPlaces(data.elements);
      await upsertPlaces(portId, places);
      console.log(`  Upserted ${places.length} places.`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`  Failed to fetch ${port.name}: ${message}`);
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
  const portIds = await upsertPorts();
  console.log(`Seeded ${portIds.size} ports.`);

  await seedPlaces(portIds);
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
