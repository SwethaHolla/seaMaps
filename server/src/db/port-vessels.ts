import { query } from './pool';
import type { ShipPosition, ShipPositionRow } from './vessels';

export async function listPortVessels(portId: number): Promise<ShipPosition[]> {
  const { rows } = await query<ShipPositionRow>(
    `SELECT mmsi,
            name,
            lat,
            lng,
            sog,
            cog,
            heading,
            seen_at AS updated_at
     FROM port_vessels
     WHERE port_id = $1
     ORDER BY seen_at DESC`,
    [portId],
  );

  return rows.map((row) => ({
    mmsi: row.mmsi,
    name: row.name,
    lat: row.lat,
    lng: row.lng,
    sog: row.sog,
    cog: row.cog,
    heading: row.heading,
    updatedAt: row.updated_at,
  }));
}
