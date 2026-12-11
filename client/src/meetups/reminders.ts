import type { MyGroup } from '../api/types';
import { HAPPENING_WINDOW_MS } from './time';

export const REMINDER_LEAD_MS = 60 * 60 * 1000;
const STORAGE_PREFIX = 'seamaps:meetup-reminder:';

export type ReminderKind = 'soon' | 'start';

export interface MeetupReminder {
  groupId: number;
  kind: ReminderKind;
  storageKey: string;
  message: string;
}

export function reminderStorageKey(
  groupId: number,
  meetupAt: string,
  kind: ReminderKind,
): string {
  return `${STORAGE_PREFIX}${groupId}|${meetupAt}|${kind}`;
}

export function isReminderFired(storageKey: string): boolean {
  try {
    return window.sessionStorage.getItem(storageKey) !== null;
  } catch {
    return false;
  }
}

export function markReminderFired(storageKey: string): void {
  try {
    window.sessionStorage.setItem(storageKey, '1');
  } catch {
    // Ignore storage failures (private mode, quota); the reminder may repeat.
  }
}

export function collectDueReminders(
  groups: MyGroup[],
  now: number,
  hasFired: (storageKey: string) => boolean = isReminderFired,
): MeetupReminder[] {
  const reminders: MeetupReminder[] = [];

  for (const group of groups) {
    if (!group.meetupAt) {
      continue;
    }
    const start = Date.parse(group.meetupAt);
    if (Number.isNaN(start)) {
      continue;
    }

    const soonKey = reminderStorageKey(group.id, group.meetupAt, 'soon');
    if (now >= start - REMINDER_LEAD_MS && now < start && !hasFired(soonKey)) {
      reminders.push({
        groupId: group.id,
        kind: 'soon',
        storageKey: soonKey,
        message: `${group.name} starts in 1 hour`,
      });
    }

    const startKey = reminderStorageKey(group.id, group.meetupAt, 'start');
    if (now >= start && now < start + HAPPENING_WINDOW_MS && !hasFired(startKey)) {
      reminders.push({
        groupId: group.id,
        kind: 'start',
        storageKey: startKey,
        message: `${group.name} is starting now`,
      });
    }
  }

  return reminders;
}
