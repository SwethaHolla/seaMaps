import { query, withTransaction } from './pool';
import type { GroupRow, PlaceRow } from './types';

export interface GroupSummary extends GroupRow {
  member_count: number;
  is_member: boolean;
}

export interface CreateGroupInput {
  portId: number;
  ownerId: number;
  name: string;
  description?: string | null;
  meetupAt?: Date | null;
}

export interface UpdateGroupInput {
  name?: string;
  description?: string | null;
  meetupAt?: Date | null;
}

export interface GroupMember {
  id: number;
  name: string;
  vessel: string | null;
}

export interface MyGroupLastMessage {
  id: number;
  senderName: string;
  body: string;
  createdAt: Date;
}

export interface MyGroup {
  id: number;
  name: string;
  portName: string;
  portTimezone: string;
  meetupAt: Date | null;
  memberCount: number;
  unreadCount: number;
  lastMessage: MyGroupLastMessage | null;
}

interface MyGroupRow {
  id: number;
  name: string;
  portName: string;
  portTimezone: string;
  meetupAt: Date | null;
  memberCount: number;
  unreadCount: number;
  lastMessageId: number | null;
  lastMessageSenderName: string | null;
  lastMessageBody: string | null;
  lastMessageCreatedAt: Date | null;
}

const GROUP_COLUMNS = 'id, port_id, owner_id, name, description, meetup_at, created_at';

const GROUP_SUMMARY_SELECT = `SELECT g.id, g.port_id, g.owner_id, g.name, g.description, g.meetup_at, g.created_at,
       (SELECT COUNT(*)::int FROM group_members gm WHERE gm.group_id = g.id) AS member_count,
       EXISTS (
         SELECT 1 FROM group_members me WHERE me.group_id = g.id AND me.user_id = $2
       ) AS is_member
     FROM groups g`;

export async function listGroups(portId: number, userId: number): Promise<GroupSummary[]> {
  const { rows } = await query<GroupSummary>(
    `${GROUP_SUMMARY_SELECT}
     WHERE g.port_id = $1
     ORDER BY g.created_at DESC, g.id DESC`,
    [portId, userId],
  );
  return rows;
}

export async function findGroupSummary(id: number, userId: number): Promise<GroupSummary | null> {
  const { rows } = await query<GroupSummary>(`${GROUP_SUMMARY_SELECT} WHERE g.id = $1`, [id, userId]);
  return rows[0] ?? null;
}

export async function findGroupById(id: number): Promise<GroupRow | null> {
  const { rows } = await query<GroupRow>(`SELECT ${GROUP_COLUMNS} FROM groups WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

export async function createGroupWithOwner(input: CreateGroupInput): Promise<GroupSummary> {
  const group = await withTransaction(async (client) => {
    const { rows } = await client.query<GroupRow>(
      `INSERT INTO groups (port_id, owner_id, name, description, meetup_at)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${GROUP_COLUMNS}`,
      [input.portId, input.ownerId, input.name, input.description ?? null, input.meetupAt ?? null],
    );
    const created = rows[0];
    await client.query('INSERT INTO group_members (group_id, user_id) VALUES ($1, $2)', [
      created.id,
      input.ownerId,
    ]);
    return created;
  });

  return { ...group, member_count: 1, is_member: true };
}

export async function updateGroup(id: number, input: UpdateGroupInput): Promise<GroupRow | null> {
  const assignments: string[] = [];
  const values: unknown[] = [];

  if (input.name !== undefined) {
    values.push(input.name);
    assignments.push(`name = $${values.length}`);
  }
  if (input.description !== undefined) {
    values.push(input.description);
    assignments.push(`description = $${values.length}`);
  }
  if (input.meetupAt !== undefined) {
    values.push(input.meetupAt);
    assignments.push(`meetup_at = $${values.length}`);
  }

  if (assignments.length === 0) {
    return findGroupById(id);
  }

  values.push(id);
  const { rows } = await query<GroupRow>(
    `UPDATE groups SET ${assignments.join(', ')} WHERE id = $${values.length} RETURNING ${GROUP_COLUMNS}`,
    values,
  );
  return rows[0] ?? null;
}

export async function deleteGroup(id: number): Promise<boolean> {
  const result = await query('DELETE FROM groups WHERE id = $1', [id]);
  return (result.rowCount ?? 0) > 0;
}

export async function listGroupMembers(groupId: number): Promise<GroupMember[]> {
  const { rows } = await query<GroupMember>(
    `SELECT u.id, u.name, u.vessel
     FROM group_members gm
     JOIN users u ON u.id = gm.user_id
     WHERE gm.group_id = $1
     ORDER BY gm.joined_at ASC, u.id ASC`,
    [groupId],
  );
  return rows;
}

export async function listGroupPlaces(groupId: number): Promise<PlaceRow[]> {
  const { rows } = await query<PlaceRow>(
    `SELECT p.id, p.osm_id, p.port_id, p.name, p.category, p.lat, p.lng, p.address, p.opening_hours, p.fetched_at
     FROM group_places gp
     JOIN places p ON p.id = gp.place_id
     WHERE gp.group_id = $1
     ORDER BY p.id ASC`,
    [groupId],
  );
  return rows;
}

export async function isMember(groupId: number, userId: number): Promise<boolean> {
  const { rows } = await query<{ present: number }>(
    'SELECT 1 AS present FROM group_members WHERE group_id = $1 AND user_id = $2',
    [groupId, userId],
  );
  return rows.length > 0;
}

export async function addMember(groupId: number, userId: number): Promise<void> {
  await query('INSERT INTO group_members (group_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [
    groupId,
    userId,
  ]);
}

export async function removeMember(groupId: number, userId: number): Promise<boolean> {
  const result = await query('DELETE FROM group_members WHERE group_id = $1 AND user_id = $2', [
    groupId,
    userId,
  ]);
  return (result.rowCount ?? 0) > 0;
}

export async function addGroupPlace(groupId: number, placeId: number, addedBy: number): Promise<void> {
  await query(
    'INSERT INTO group_places (group_id, place_id, added_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
    [groupId, placeId, addedBy],
  );
}

export async function listMyGroups(userId: number): Promise<MyGroup[]> {
  // One query: membership rows drive the list, with lateral lookups for the last message.
  const { rows } = await query<MyGroupRow>(
    `SELECT g.id, g.name,
            p.name AS "portName", p.timezone AS "portTimezone", g.meetup_at AS "meetupAt",
            (SELECT COUNT(*)::int FROM group_members gm WHERE gm.group_id = g.id) AS "memberCount",
            (
              SELECT COUNT(*)::int
              FROM messages m
              WHERE m.group_id = g.id
                AND m.sender_id <> $1
                AND m.id > COALESCE(mine.last_read_message_id, 0)
            ) AS "unreadCount",
            lm.id::int AS "lastMessageId",
            lm.sender_name AS "lastMessageSenderName",
            lm.body AS "lastMessageBody",
            lm.created_at AS "lastMessageCreatedAt"
     FROM group_members mine
     JOIN groups g ON g.id = mine.group_id
     JOIN ports p ON p.id = g.port_id
     LEFT JOIN LATERAL (
       SELECT m.id, u.name AS sender_name, left(m.body, 80) AS body, m.created_at
       FROM messages m
       JOIN users u ON u.id = m.sender_id
       WHERE m.group_id = g.id
       ORDER BY m.id DESC
       LIMIT 1
     ) lm ON true
     WHERE mine.user_id = $1
     ORDER BY COALESCE(lm.created_at, g.created_at) DESC, g.id DESC`,
    [userId],
  );

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    portName: row.portName,
    portTimezone: row.portTimezone,
    meetupAt: row.meetupAt,
    memberCount: row.memberCount,
    unreadCount: row.unreadCount,
    lastMessage:
      row.lastMessageId === null
        ? null
        : {
            id: row.lastMessageId,
            senderName: row.lastMessageSenderName ?? '',
            body: row.lastMessageBody ?? '',
            createdAt: row.lastMessageCreatedAt as Date,
          },
  }));
}
