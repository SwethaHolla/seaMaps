import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MyGroup } from '../api/types';
import { isReminderFired, reminderStorageKey } from './reminders';
import type { MeetupReminder } from './reminders';
import { REMINDER_INTERVAL_MS, useMeetupReminders } from './useMeetupReminders';

function makeGroup(overrides: Partial<MyGroup> = {}): MyGroup {
  return {
    id: 1,
    name: 'Cafe Crawl',
    portName: 'Rotterdam',
    portTimezone: 'Europe/Amsterdam',
    meetupAt: null,
    memberCount: 3,
    unreadCount: 0,
    lastMessage: null,
    ...overrides,
  };
}

function Probe({
  groups,
  onReminder,
}: {
  groups: MyGroup[];
  onReminder: (reminder: MeetupReminder) => void;
}) {
  useMeetupReminders(groups, onReminder);
  return null;
}

const START = new Date('2026-06-01T12:00:00.000Z');

beforeEach(() => {
  vi.useFakeTimers();
  window.sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('useMeetupReminders', () => {
  it('fires the one-hour warning once and marks it as fired', () => {
    vi.setSystemTime(new Date(START.getTime() - 30 * 60 * 1000));
    const onReminder = vi.fn();
    const meetupAt = START.toISOString();

    render(<Probe groups={[makeGroup({ meetupAt })]} onReminder={onReminder} />);

    expect(onReminder).toHaveBeenCalledTimes(1);
    expect(onReminder).toHaveBeenCalledWith(
      expect.objectContaining({ groupId: 1, kind: 'soon', message: 'Cafe Crawl starts in 1 hour' }),
    );
    expect(isReminderFired(reminderStorageKey(1, meetupAt, 'soon'))).toBe(true);

    vi.advanceTimersByTime(REMINDER_INTERVAL_MS * 4);
    expect(onReminder).toHaveBeenCalledTimes(1);
  });

  it('fires the starting-now reminder at the meetup time', () => {
    vi.setSystemTime(new Date(START.getTime() + 5 * 60 * 1000));
    const onReminder = vi.fn();

    render(<Probe groups={[makeGroup({ meetupAt: START.toISOString() })]} onReminder={onReminder} />);

    expect(onReminder).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'start', message: 'Cafe Crawl is starting now' }),
    );
  });

  it('re-arms when the meetup time changes', () => {
    vi.setSystemTime(new Date(START.getTime() - 30 * 60 * 1000));
    const onReminder = vi.fn();

    const { rerender } = render(
      <Probe groups={[makeGroup({ meetupAt: START.toISOString() })]} onReminder={onReminder} />,
    );
    expect(onReminder).toHaveBeenCalledTimes(1);

    const moved = new Date(START.getTime() + 15 * 60 * 1000).toISOString();
    rerender(<Probe groups={[makeGroup({ meetupAt: moved })]} onReminder={onReminder} />);

    expect(onReminder).toHaveBeenCalledTimes(2);
  });

  it('stays quiet outside the reminder window', () => {
    vi.setSystemTime(new Date(START.getTime() - 2 * 60 * 60 * 1000));
    const onReminder = vi.fn();

    render(<Probe groups={[makeGroup({ meetupAt: START.toISOString() })]} onReminder={onReminder} />);

    vi.advanceTimersByTime(REMINDER_INTERVAL_MS);
    expect(onReminder).not.toHaveBeenCalled();
  });
});
