import { query } from './pool';

export interface MessageWithSender {
  id: number;
  senderId: number;
  senderName: string;
  body: string;
  createdAt: Date;
}

export interface MessageReader {
  userId: number;
  name: string;
  lastReadMessageId: number | null;
}

export interface MessagePage {
  messages: MessageWithSender[];
  hasMore: boolean;
}

export interface ListMessagesOptions {
  after?: number;
  before?: number;
  limit: number;
}

const MESSAGE_COLUMNS = `m.id::int AS id, m.sender_id AS "senderId", u.name AS "senderName",
       m.body, m.created_at AS "createdAt"`;
const MESSAGE_FROM = `FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.group_id = $1`;

export async function listGroupMessages(
  groupId: number,
  options: ListMessagesOptions,
): Promise<MessagePage> {
  const { after, before, limit } = options;
  // Fetch one extra row to detect whether more messages exist in the scroll direction.
  const take = limit + 1;
  let sql: string;
  let params: unknown[];

  if (after !== undefined) {
    sql = `SELECT ${MESSAGE_COLUMNS} ${MESSAGE_FROM} AND m.id > $2 ORDER BY m.id ASC LIMIT $3`;
    params = [groupId, after, take];
  } else if (before !== undefined) {
    sql = `SELECT ${MESSAGE_COLUMNS} ${MESSAGE_FROM} AND m.id < $2 ORDER BY m.id DESC LIMIT $3`;
    params = [groupId, before, take];
  } else {
    sql = `SELECT ${MESSAGE_COLUMNS} ${MESSAGE_FROM} ORDER BY m.id DESC LIMIT $2`;
    params = [groupId, take];
  }

  const { rows } = await query<MessageWithSender>(sql, params);
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);

  // Older/newest pages are fetched descending; return every page in ascending order.
  const messages = after !== undefined ? page : page.reverse();
  return { messages, hasMore };
}

export async function createMessage(
  groupId: number,
  senderId: number,
  body: string,
): Promise<MessageWithSender> {
  const { rows } = await query<MessageWithSender>(
    `WITH inserted AS (
       INSERT INTO messages (group_id, sender_id, body)
       VALUES ($1, $2, $3)
       RETURNING id, sender_id, body, created_at
     )
     SELECT inserted.id::int AS id, inserted.sender_id AS "senderId", u.name AS "senderName",
            inserted.body, inserted.created_at AS "createdAt"
     FROM inserted JOIN users u ON u.id = inserted.sender_id`,
    [groupId, senderId, body],
  );
  return rows[0];
}

export async function listMessageReaders(groupId: number): Promise<MessageReader[]> {
  const { rows } = await query<MessageReader>(
    `SELECT gm.user_id::int AS "userId", u.name, gm.last_read_message_id::int AS "lastReadMessageId"
     FROM group_members gm
     JOIN users u ON u.id = gm.user_id
     WHERE gm.group_id = $1
     ORDER BY gm.joined_at ASC, u.id ASC`,
    [groupId],
  );
  return rows;
}

export async function messageBelongsToGroup(messageId: number, groupId: number): Promise<boolean> {
  const { rows } = await query<{ id: number }>(
    'SELECT id FROM messages WHERE id = $1 AND group_id = $2',
    [messageId, groupId],
  );
  return rows.length > 0;
}

export async function markGroupRead(
  groupId: number,
  userId: number,
  lastMessageId: number,
): Promise<void> {
  await query(
    `UPDATE group_members
     SET last_read_message_id = GREATEST(COALESCE(last_read_message_id, 0), $3)
     WHERE group_id = $1 AND user_id = $2`,
    [groupId, userId, lastMessageId],
  );
}
