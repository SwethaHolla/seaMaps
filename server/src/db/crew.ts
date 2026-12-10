import { query } from './pool';
import type { UserRole } from './types';

export interface CrewProfile {
  id: number;
  name: string;
  vessel: string | null;
  role: UserRole;
  next_port_name: string | null;
}

export async function sharesGroup(a: number, b: number): Promise<boolean> {
  const { rows } = await query<{ shared: number }>(
    `SELECT 1 AS shared
     FROM group_members mine
     JOIN group_members theirs ON theirs.group_id = mine.group_id
     WHERE mine.user_id = $1 AND theirs.user_id = $2
     LIMIT 1`,
    [a, b],
  );
  return rows.length > 0;
}

export async function findCrewProfile(id: number): Promise<CrewProfile | null> {
  const { rows } = await query<CrewProfile>(
    `SELECT u.id, u.name, u.vessel, u.role, p.name AS next_port_name
     FROM users u
     LEFT JOIN ports p ON p.id = u.next_port_id
     WHERE u.id = $1`,
    [id],
  );
  return rows[0] ?? null;
}
