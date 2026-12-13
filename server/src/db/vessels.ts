import { query } from './pool';

// The demo account always has a port so the seeded experience is never empty.
const DEMO_EMAIL = 'demo@seamaps.app';

export interface EffectivePortRow {
  port_id: number | null;
}

export interface ShipPositionRow {
  mmsi: string;
  name: string | null;
  lat: number;
  lng: number;
  sog: number | null;
  cog: number | null;
  heading: number | null;
  updated_at: Date;
}

export interface ShipPosition {
  mmsi: string;
  name: string | null;
  lat: number;
  lng: number;
  sog: number | null;
  cog: number | null;
  heading: number | null;
  updatedAt: Date;
}

export async function getShipForUser(userId: number): Promise<ShipPosition | null> {
  const { rows } = await query<ShipPositionRow>(
    `SELECT mmsi, name, lat, lng, sog, cog, heading, updated_at
     FROM (
       SELECT v.mmsi,
              v.name,
              v.last_lat AS lat,
              v.last_lng AS lng,
              v.last_sog AS sog,
              v.last_cog AS cog,
              v.last_heading AS heading,
              v.position_updated_at AS updated_at
       FROM users u
       JOIN vessels v ON v.mmsi = u.vessel_mmsi
       WHERE u.id = $1
         AND v.position_updated_at IS NOT NULL
         AND v.last_lat IS NOT NULL
         AND v.last_lng IS NOT NULL
       UNION ALL
       SELECT pv.mmsi,
              pv.name,
              pv.lat,
              pv.lng,
              pv.sog,
              pv.cog,
              pv.heading,
              pv.seen_at AS updated_at
       FROM users u
       JOIN port_vessels pv ON pv.mmsi = u.vessel_mmsi
       WHERE u.id = $1
     ) AS positions
     ORDER BY updated_at DESC
     LIMIT 1`,
    [userId],
  );

  const row = rows[0];
  if (!row) {
    return null;
  }

  return {
    mmsi: row.mmsi,
    name: row.name,
    lat: row.lat,
    lng: row.lng,
    sog: row.sog,
    cog: row.cog,
    heading: row.heading,
    updatedAt: row.updated_at,
  };
}

export async function getShipByMmsi(mmsi: string): Promise<ShipPosition | null> {
  const { rows } = await query<ShipPositionRow>(
    `SELECT mmsi, name, lat, lng, sog, cog, heading, updated_at
     FROM (
       SELECT v.mmsi,
              v.name,
              v.last_lat AS lat,
              v.last_lng AS lng,
              v.last_sog AS sog,
              v.last_cog AS cog,
              v.last_heading AS heading,
              v.position_updated_at AS updated_at
       FROM vessels v
       WHERE v.mmsi = $1
         AND v.position_updated_at IS NOT NULL
         AND v.last_lat IS NOT NULL
         AND v.last_lng IS NOT NULL
       UNION ALL
       SELECT pv.mmsi,
              pv.name,
              pv.lat,
              pv.lng,
              pv.sog,
              pv.cog,
              pv.heading,
              pv.seen_at AS updated_at
       FROM port_vessels pv
       WHERE pv.mmsi = $1
     ) AS positions
     ORDER BY updated_at DESC
     LIMIT 1`,
    [mmsi],
  );

  const row = rows[0];
  if (!row) {
    return null;
  }

  return {
    mmsi: row.mmsi,
    name: row.name,
    lat: row.lat,
    lng: row.lng,
    sog: row.sog,
    cog: row.cog,
    heading: row.heading,
    updatedAt: row.updated_at,
  };
}

export async function ensureVessel(mmsi: string): Promise<void> {
  await query('INSERT INTO vessels (mmsi) VALUES ($1) ON CONFLICT (mmsi) DO NOTHING', [mmsi]);
}

export async function getEffectivePort(userId: number): Promise<number | null> {
  const { rows } = await query<EffectivePortRow>(
    `SELECT
       CASE
         WHEN u.next_port_id IS NOT NULL THEN u.next_port_id
         WHEN v.ais_updated_at IS NOT NULL
              AND v.ais_updated_at > now() - INTERVAL '72 hours'
              AND v.matched_port_id IS NOT NULL THEN v.matched_port_id
         WHEN u.email = $2 THEN (SELECT id FROM ports WHERE name = 'Rotterdam')
         ELSE NULL
       END AS port_id
     FROM users u
     LEFT JOIN vessels v ON v.mmsi = u.vessel_mmsi
     WHERE u.id = $1`,
    [userId, DEMO_EMAIL],
  );

  return rows[0]?.port_id ?? null;
}
