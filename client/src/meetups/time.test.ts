import { describe, expect, it } from 'vitest';
import type { MyGroup } from '../api/types';
import { formatCountdown, formatMeetupTime, getMeetupEntries } from './time';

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

const NOW = Date.parse('2026-06-01T12:00:00.000Z');

describe('getMeetupEntries', () => {
  it('keeps upcoming and recently started meetups, sorts happening first then soonest', () => {
    const groups = [
      makeGroup({ id: 1, meetupAt: '2026-06-01T14:00:00.000Z' }),
      makeGroup({ id: 2, meetupAt: '2026-06-01T11:30:00.000Z' }),
      makeGroup({ id: 3, meetupAt: '2026-06-01T13:00:00.000Z' }),
      makeGroup({ id: 4, meetupAt: '2026-06-01T09:00:00.000Z' }),
      makeGroup({ id: 5, meetupAt: null }),
      makeGroup({ id: 6, meetupAt: 'not-a-date' }),
    ];

    const entries = getMeetupEntries(groups, NOW);

    expect(entries.map((entry) => entry.group.id)).toEqual([2, 3, 1]);
    expect(entries.map((entry) => entry.happening)).toEqual([true, false, false]);
  });
});

describe('formatCountdown', () => {
  it('formats hours and minutes', () => {
    expect(formatCountdown(NOW + (2 * 60 + 15) * 60 * 1000, NOW)).toBe('in 2h 15m');
  });

  it('formats whole hours', () => {
    expect(formatCountdown(NOW + 2 * 60 * 60 * 1000, NOW)).toBe('in 2h');
  });

  it('formats days', () => {
    expect(formatCountdown(NOW + 3 * 24 * 60 * 60 * 1000, NOW)).toBe('in 3 days');
    expect(formatCountdown(NOW + 24 * 60 * 60 * 1000, NOW)).toBe('in 1 day');
  });

  it('formats under a minute and happening now', () => {
    expect(formatCountdown(NOW + 30_000, NOW)).toBe('in <1m');
    expect(formatCountdown(NOW, NOW)).toBe('Happening now');
  });
});

describe('formatMeetupTime', () => {
  it('shows the port time and the device time when they differ', () => {
    expect(
      formatMeetupTime('2026-06-01T12:00:00.000Z', 'Rotterdam', 'Europe/Amsterdam', 'UTC'),
    ).toBe('14:00 Rotterdam · 12:00 your time');
  });

  it('shows a single time when the zones match', () => {
    expect(
      formatMeetupTime('2026-06-01T12:00:00.000Z', 'Rotterdam', 'Europe/Amsterdam', 'Europe/Amsterdam'),
    ).toBe('14:00 Rotterdam');
  });
});
