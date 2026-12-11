import type { MyGroup } from '../api/types';
import type { GroupNotification } from './types';

const PREVIEW_LENGTH = 60;

function preview(body: string): string {
  const trimmed = body.trim();
  if (trimmed.length <= PREVIEW_LENGTH) {
    return trimmed;
  }
  return `${trimmed.slice(0, PREVIEW_LENGTH)}…`;
}

export function buildGroupNotifications(
  previous: MyGroup[] | null,
  next: MyGroup[],
  options: { currentUserName: string; activeGroupId: number | null },
): GroupNotification[] {
  if (!previous) {
    return [];
  }

  const previousById = new Map(previous.map((group) => [group.id, group]));
  const notifications: GroupNotification[] = [];

  for (const group of next) {
    const before = previousById.get(group.id);
    const lastMessage = group.lastMessage;
    if (!before || !lastMessage) {
      continue;
    }
    if (group.id === options.activeGroupId) {
      continue;
    }
    if (lastMessage.senderName === options.currentUserName) {
      continue;
    }

    const previousLastId = before.lastMessage?.id ?? 0;
    if (lastMessage.id <= previousLastId) {
      continue;
    }

    const newCount = Math.max(1, group.unreadCount - before.unreadCount);
    notifications.push({
      groupId: group.id,
      message:
        newCount === 1
          ? `${lastMessage.senderName} in ${group.name}: ${preview(lastMessage.body)}`
          : `${newCount} new messages in ${group.name}`,
    });
  }

  return notifications;
}
