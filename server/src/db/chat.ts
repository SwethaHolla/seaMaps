import { query } from './pool';

export interface ChatPort {
  id: number;
  name: string;
  lat: number;
  lng: number;
}

export interface ChatPlace {
  id: number;
  name: string;
  category: string;
  opening_hours: string | null;
  distance_km: number;
}

// COALESCE is not needed here: the origin is always the user's next port.
const DISTANCE_SQL = `ROUND(
  (
    2 * 6371 * asin(
      sqrt(
        power(sin(radians((p.lat - $3::double precision) / 2)), 2)
        + cos(radians(p.lat)) * cos(radians($3::double precision))
          * power(sin(radians((p.lng - $4::double precision) / 2)), 2)
      )
    )
  )::numeric,
  3
)::double precision`;

export async function findNextPort(userId: number): Promise<ChatPort | null> {
  const { rows } = await query<ChatPort>(
    `SELECT p.id, p.name, p.lat, p.lng
     FROM users u
     JOIN ports p ON p.id = u.next_port_id
     WHERE u.id = $1`,
    [userId],
  );
  return rows[0] ?? null;
}

export async function listChatPlaces(
  portId: number,
  lat: number,
  lng: number,
  placeId: number | null,
  limit = 30,
): Promise<ChatPlace[]> {
  const { rows } = await query<ChatPlace>(
    `SELECT p.id, p.name, p.category, p.opening_hours, ${DISTANCE_SQL} AS distance_km
     FROM places p
     WHERE p.port_id = $1
     ORDER BY (p.id = $2::int) DESC NULLS LAST, distance_km ASC, p.id ASC
     LIMIT $5`,
    [portId, placeId, lat, lng, limit],
  );
  return rows;
}
