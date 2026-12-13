import { Pool } from 'pg';
import { normalizeDestination } from '../ais/matchDestination';
import type { AliasMap } from '../ais/matchDestination';
import { fetchOpenWatersVessels, parseOpenWatersResponse } from '../ais/openWaters';
import type { ShipPosition, VesselReport } from '../ais/openWaters';
import { sslForConnection } from '../db/connection';
import { persistPortSnapshot, runPortVesselSync } from './portVessels';

export type { ShipPosition, VesselReport } from '../ais/openWaters';

export interface AisSyncOptions {
  mmsis: string[];
  aliases: AliasMap;
  onReport: (report: VesselReport) => Promise<void> | void;
  onPosition?: (position: ShipPosition) => Promise<void> | void;
  fetchFn?: typeof fetch;
  url?: string;
  userAgent?: string;
  now?: Date;
  log?: (message: string) => void;
}

export async function runAisSync(
  options: AisSyncOptions,
): Promise<{ received: number; reported: number; positioned: number }> {
  const { mmsis, aliases, onReport, onPosition, log = () => {} } = options;
  const wanted = new Set(mmsis);
  const reported = new Set<string>();
  const positioned = new Set<string>();
  let received = 0;

  if (mmsis.length === 0) {
    log('AIS sync finished: no vessel MMSIs configured');
    return { received, reported: 0, positioned: 0 };
  }

  const payloads = await fetchOpenWatersVessels(mmsis, {
    fetchFn: options.fetchFn,
    url: options.url,
    userAgent: options.userAgent,
  });
  const now = options.now ?? new Date();

  for (const payload of payloads) {
    const { reports, positions } = parseOpenWatersResponse(payload, aliases, now);

    for (const report of reports) {
      if (!wanted.has(report.mmsi)) {
        continue;
      }
      received += 1;
      reported.add(report.mmsi);
      await onReport(report);
    }

    if (onPosition) {
      for (const position of positions) {
        if (!wanted.has(position.mmsi)) {
          continue;
        }
        received += 1;
        positioned.add(position.mmsi);
        await onPosition(position);
      }
    }
  }

  log(
    `AIS sync finished: received ${received}, reported ${reported.size}/${wanted.size}, positioned ${positioned.size}/${wanted.size}`,
  );
  return { received, reported: reported.size, positioned: positioned.size };
}

export async function persistReport(pool: Pool, report: VesselReport): Promise<void> {
  const observedAt = report.seenAt ?? new Date();
  const previous = await pool.query<{ ais_destination_raw: string | null }>(
    'SELECT ais_destination_raw FROM vessels WHERE mmsi = $1',
    [report.mmsi],
  );
  const hadVessel = previous.rows.length > 0;
  const previousDestination = previous.rows[0]?.ais_destination_raw ?? null;
  const destinationChanged = hadVessel && previousDestination !== report.destination;

  await pool.query(
    `INSERT INTO vessels (mmsi, name, ais_destination_raw, ais_eta, matched_port_id, ais_updated_at)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (mmsi) DO UPDATE SET
       name = COALESCE(EXCLUDED.name, vessels.name),
       ais_destination_raw = EXCLUDED.ais_destination_raw,
       ais_eta = EXCLUDED.ais_eta,
       matched_port_id = EXCLUDED.matched_port_id,
       ais_updated_at = EXCLUDED.ais_updated_at`,
    [report.mmsi, report.name, report.destination, report.eta, report.matchedPortId, observedAt],
  );

  if (destinationChanged) {
    // A manual override only survives while the AIS destination it was set against is unchanged.
    await pool.query(
      `UPDATE users
       SET next_port_id = NULL, override_destination_raw = NULL
       WHERE vessel_mmsi = $1 AND override_destination_raw IS DISTINCT FROM $2`,
      [report.mmsi, report.destination],
    );
  }
}

export async function persistPosition(pool: Pool, position: ShipPosition): Promise<void> {
  const observedAt = position.seenAt ?? new Date();
  await pool.query(
    `INSERT INTO vessels (mmsi, last_lat, last_lng, last_sog, last_cog, last_heading, position_updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (mmsi) DO UPDATE SET
       last_lat = EXCLUDED.last_lat,
       last_lng = EXCLUDED.last_lng,
       last_sog = EXCLUDED.last_sog,
       last_cog = EXCLUDED.last_cog,
       last_heading = EXCLUDED.last_heading,
       position_updated_at = EXCLUDED.position_updated_at`,
    [
      position.mmsi,
      position.lat,
      position.lng,
      position.sog,
      position.cog,
      position.heading,
      observedAt,
    ],
  );
}

export async function main(): Promise<void> {
  try {
    process.loadEnvFile();
  } catch {
    // No .env file is present; rely on variables from the process environment.
  }

  const databaseUrl = process.env.DATABASE_URL;

  if (!databaseUrl) {
    console.error('DATABASE_URL is required to run the AIS sync.');
    process.exitCode = 1;
    return;
  }

  const pool = new Pool({ connectionString: databaseUrl, ssl: sslForConnection(databaseUrl) });

  try {
    const { rows } = await pool.query<{ mmsi: string }>('SELECT mmsi FROM vessels ORDER BY mmsi');
    const mmsis = rows.map((row) => row.mmsi);

    if (mmsis.length > 0) {
      const aliasRows = await pool.query<{ alias: string; port_id: number }>(
        'SELECT alias, port_id FROM port_aliases',
      );
      const aliases: AliasMap = new Map();
      for (const row of aliasRows.rows) {
        aliases.set(normalizeDestination(row.alias), row.port_id);
      }

      await runAisSync({
        mmsis,
        aliases,
        userAgent: process.env.AIS_USER_AGENT,
        onReport: (report) => persistReport(pool, report),
        onPosition: (position) => persistPosition(pool, position),
        log: (message) => console.log(message),
      });
    } else {
      console.log('No tracked vessel MMSIs configured.');
    }

    const portRows = await pool.query<{ id: number; lat: number; lng: number }>(
      'SELECT id, lat, lng FROM ports ORDER BY id',
    );

    if (portRows.rows.length === 0) {
      console.log('No ports configured; skipped the port AIS snapshot.');
      return;
    }

    await runPortVesselSync({
      ports: portRows.rows,
      userAgent: process.env.AIS_USER_AGENT,
      onSnapshot: (portId, vessels) => persistPortSnapshot(pool, portId, vessels),
      log: (message) => console.log(message),
    });
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('AIS sync failed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  });
}
