import { query } from './pool';
import type { PortRow } from './types';

export async function listPorts(): Promise<PortRow[]> {
  const { rows } = await query<PortRow>('SELECT id, name, country, lat, lng FROM ports ORDER BY id');
  return rows;
}

export async function findPortById(id: number): Promise<PortRow | null> {
  const { rows } = await query<PortRow>(
    'SELECT id, name, country, lat, lng FROM ports WHERE id = $1',
    [id],
  );
  return rows[0] ?? null;
}

export async function portExists(id: number): Promise<boolean> {
  const { rows } = await query<{ id: number }>('SELECT id FROM ports WHERE id = $1', [id]);
  return rows.length > 0;
}
