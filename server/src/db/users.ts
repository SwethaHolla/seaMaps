import { query } from './pool';
import type { UserRole, UserRow } from './types';

export interface PublicUser {
  id: number;
  email: string;
  name: string;
  vessel: string | null;
  vesselMmsi: string | null;
  role: UserRole;
  nextPortId: number | null;
  createdAt: Date;
}

export interface CreateUserInput {
  email: string;
  passwordHash: string;
  name: string;
  vessel?: string;
}

export interface UpdateUserInput {
  name?: string;
  vessel?: string | null;
  vesselMmsi?: string | null;
  nextPortId?: number | null;
}

const USER_COLUMNS =
  'id, email, password_hash, name, vessel, role, next_port_id, vessel_mmsi, override_destination_raw, created_at';

export function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    vessel: row.vessel,
    vesselMmsi: row.vessel_mmsi,
    role: row.role,
    nextPortId: row.next_port_id,
    createdAt: row.created_at,
  };
}

export async function findUserByEmail(email: string): Promise<UserRow | null> {
  const { rows } = await query<UserRow>(`SELECT ${USER_COLUMNS} FROM users WHERE email = $1`, [email]);
  return rows[0] ?? null;
}

export async function findUserById(id: number): Promise<UserRow | null> {
  const { rows } = await query<UserRow>(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

export async function createUser(input: CreateUserInput): Promise<UserRow> {
  const { rows } = await query<UserRow>(
    `INSERT INTO users (email, password_hash, name, vessel)
     VALUES ($1, $2, $3, $4)
     RETURNING ${USER_COLUMNS}`,
    [input.email, input.passwordHash, input.name, input.vessel ?? null],
  );
  return rows[0];
}

export async function updateUser(id: number, input: UpdateUserInput): Promise<UserRow | null> {
  const assignments: string[] = [];
  const values: unknown[] = [];

  if (input.name !== undefined) {
    values.push(input.name);
    assignments.push(`name = $${values.length}`);
  }
  if (input.vessel !== undefined) {
    values.push(input.vessel);
    assignments.push(`vessel = $${values.length}`);
  }
  if (input.vesselMmsi !== undefined) {
    values.push(input.vesselMmsi);
    assignments.push(`vessel_mmsi = $${values.length}`);
  }
  if (input.nextPortId !== undefined) {
    values.push(input.nextPortId);
    assignments.push(`next_port_id = $${values.length}`);
    // Remember the AIS destination at override time so a later AIS change can clear it.
    assignments.push(
      input.nextPortId === null
        ? 'override_destination_raw = NULL'
        : 'override_destination_raw = (SELECT v.ais_destination_raw FROM vessels v WHERE v.mmsi = users.vessel_mmsi)',
    );
  }

  if (assignments.length === 0) {
    return findUserById(id);
  }

  values.push(id);
  const { rows } = await query<UserRow>(
    `UPDATE users SET ${assignments.join(', ')} WHERE id = $${values.length} RETURNING ${USER_COLUMNS}`,
    values,
  );
  return rows[0] ?? null;
}
