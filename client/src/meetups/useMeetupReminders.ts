import { useCallback, useEffect, useRef } from 'react';
import type { MyGroup } from '../api/types';
import { collectDueReminders, markReminderFired } from './reminders';
import type { MeetupReminder } from './reminders';

export const REMINDER_INTERVAL_MS = 30_000;

export function useMeetupReminders(
  groups: MyGroup[],
  onReminder: (reminder: MeetupReminder) => void,
): void {
  const groupsRef = useRef(groups);
  groupsRef.current = groups;
  const onReminderRef = useRef(onReminder);
  onReminderRef.current = onReminder;

  const check = useCallback(() => {
    const due = collectDueReminders(groupsRef.current, Date.now());
    for (const reminder of due) {
      markReminderFired(reminder.storageKey);
      onReminderRef.current(reminder);
    }
  }, []);

  useEffect(() => {
    check();
  }, [check, groups]);

  useEffect(() => {
    const timer = window.setInterval(check, REMINDER_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [check]);
}
