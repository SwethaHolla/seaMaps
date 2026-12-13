import { query } from './pool';
import type { SeedPlace } from './seed-data/overpass';
import type { PlaceRow } from './types';

export interface PlaceWithDistance extends PlaceRow {
  distance_km: number;
}

export interface ListPlacesFilter {
  portId: number;
  category?: string;
  lat?: number;
  lng?: number;
  limit: number;
}

const PLACE_COLUMNS =
  'p.id, p.osm_id, p.port_id, p.name, p.category, p.lat, p.lng, p.address, p.opening_hours, p.fetched_at';

// Haversine distance in km; COALESCE falls back to the port coordinates when lat/lng are not supplied.
const DISTANCE_SQL = `ROUND(
  (
    2 * 6371 * asin(
      sqrt(
        power(sin(radians((p.lat - COALESCE($2::double precision, po.lat)) / 2)), 2)
        + cos(radians(p.lat)) * cos(radians(COALESCE($2::double precision, po.lat)))
          * power(sin(radians((p.lng - COALESCE($3::double precision, po.lng)) / 2)), 2)
      )
    )
  )::numeric,
  3
)::double precision`;

export async function listPlaces(filter: ListPlacesFilter): Promise<PlaceWithDistance[]> {
  const params: unknown[] = [filter.portId, filter.lat ?? null, filter.lng ?? null];

  let categoryClause = '';
  if (filter.category !== undefined) {
    params.push(filter.category);
    categoryClause = `AND p.category = $${params.length}`;
  }

  params.push(filter.limit);
  const limitClause = `$${params.length}`;

  const { rows } = await query<PlaceWithDistance>(
    `SELECT ${PLACE_COLUMNS}, ${DISTANCE_SQL} AS distance_km
     FROM places p
     JOIN ports po ON po.id = p.port_id
     WHERE p.port_id = $1
       ${categoryClause}
     ORDER BY distance_km ASC, p.id ASC
     LIMIT ${limitClause}`,
    params,
  );
  return rows;
}

export async function findPlaceById(id: number): Promise<PlaceRow | null> {
  const { rows } = await query<PlaceRow>(
    `SELECT id, osm_id, port_id, name, category, lat, lng, address, opening_hours, fetched_at
     FROM places
     WHERE id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

export async function upsertPlaces(portId: number, places: SeedPlace[]): Promise<void> {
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
