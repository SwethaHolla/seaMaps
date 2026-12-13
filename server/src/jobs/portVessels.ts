import type { Pool } from 'pg';
import type { AliasMap } from '../ais/matchDestination';
import {
  boundingBoxAround,
  fetchOpenWatersArea,
  parseOpenWatersResponse,
} from '../ais/openWaters';

const PORT_VESSEL_RADIUS_KM = 15;

export interface PortVesselPort {
  id: number;
  lat: number;
  lng: number;
}

export interface PortVessel {
  mmsi: string;
  name: string | null;
  destination: string | null;
  eta: Date | null;
  lat: number;
  lng: number;
  sog: number | null;
  cog: number | null;
  heading: number | null;
  seenAt: Date;
}

export interface PortVesselSyncOptions {
  ports: PortVesselPort[];
  onSnapshot: (portId: number, vessels: PortVessel[]) => Promise<void> | void;
  fetchFn?: typeof fetch;
  url?: string;
  userAgent?: string;
  now?: Date;
  log?: (message: string) => void;
}

export async function runPortVesselSync(
  options: PortVesselSyncOptions,
): Promise<{ ports: number; vessels: number; failed: number }> {
  const { ports, onSnapshot, log = () => {} } = options;
  const now = options.now ?? new Date();
  const aliases: AliasMap = new Map();
  let syncedPorts = 0;
  let totalVessels = 0;
  let failedPorts = 0;

  for (const port of ports) {
    try {
      const payload = await fetchOpenWatersArea(
        boundingBoxAround(port.lat, port.lng, PORT_VESSEL_RADIUS_KM),
        {
          fetchFn: options.fetchFn,
          url: options.url,
          userAgent: options.userAgent,
        },
      );
      const { reports, positions } = parseOpenWatersResponse(payload, aliases, now);
      const positionsByMmsi = new Map(positions.map((position) => [position.mmsi, position]));
      const vesselsByMmsi = new Map<string, PortVessel>();

      for (const report of reports) {
        const position = positionsByMmsi.get(report.mmsi);
        if (!position) {
          continue;
        }
        vesselsByMmsi.set(report.mmsi, {
          mmsi: report.mmsi,
          name: report.name,
          destination: report.destination,
          eta: report.eta,
          lat: position.lat,
          lng: position.lng,
          sog: position.sog,
          cog: position.cog,
          heading: position.heading,
          seenAt: report.seenAt ?? position.seenAt ?? now,
        });
      }

      const vessels = [...vesselsByMmsi.values()];
      await onSnapshot(port.id, vessels);
      syncedPorts += 1;
      totalVessels += vessels.length;
    } catch {
      failedPorts += 1;
    }
  }

  log(
    `Port AIS snapshot finished: ${syncedPorts}/${ports.length} ports, ${totalVessels} vessels, ${failedPorts} failed`,
  );
  return { ports: syncedPorts, vessels: totalVessels, failed: failedPorts };
}

export async function persistPortSnapshot(
  pool: Pool,
  portId: number,
  vessels: PortVessel[],
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM port_vessels WHERE port_id = $1', [portId]);

    for (const vessel of vessels) {
      await client.query(
        `INSERT INTO port_vessels
           (port_id, mmsi, name, destination, eta, lat, lng, sog, cog, heading, seen_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          portId,
          vessel.mmsi,
          vessel.name,
          vessel.destination,
          vessel.eta,
          vessel.lat,
          vessel.lng,
          vessel.sog,
          vessel.cog,
          vessel.heading,
          vessel.seenAt,
        ],
      );
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
