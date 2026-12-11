import type { MyGroup } from '../api/types';

export const HAPPENING_WINDOW_MS = 2 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

export interface MeetupEntry {
  group: MyGroup;
  start: number;
  happening: boolean;
}

export function getMeetupEntries(groups: MyGroup[], now: number): MeetupEntry[] {
  const entries: MeetupEntry[] = [];

  for (const group of groups) {
    if (!group.meetupAt) {
      continue;
    }
    const start = Date.parse(group.meetupAt);
    if (Number.isNaN(start)) {
      continue;
    }

    const happening = start <= now && now - start < HAPPENING_WINDOW_MS;
    const upcoming = start > now;
    if (!happening && !upcoming) {
      continue;
    }

    entries.push({ group, start, happening });
  }

  entries.sort((a, b) => {
    if (a.happening !== b.happening) {
      return a.happening ? -1 : 1;
    }
    return a.start - b.start;
  });

  return entries;
}

export function formatCountdown(start: number, now: number): string {
  const diff = start - now;
  if (diff <= 0) {
    return 'Happening now';
  }

  const days = Math.floor(diff / DAY_MS);
  if (days >= 1) {
    return `in ${days} day${days === 1 ? '' : 's'}`;
  }

  const hours = Math.floor(diff / HOUR_MS);
  const minutes = Math.floor((diff % HOUR_MS) / MINUTE_MS);
  if (hours > 0) {
    return minutes > 0 ? `in ${hours}h ${minutes}m` : `in ${hours}h`;
  }
  if (minutes > 0) {
    return `in ${minutes}m`;
  }
  return 'in <1m';
}

function formatTimeInZone(date: Date, timeZone: string | undefined): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    ...(timeZone ? { timeZone } : {}),
  }).format(date);
}

export function formatMeetupTime(
  iso: string,
  portName: string,
  portTimezone: string,
  deviceTimezone?: string,
): string {
  const date = new Date(iso);
  const portTime = formatTimeInZone(date, portTimezone);
  const deviceTime = formatTimeInZone(date, deviceTimezone);

  if (portTime === deviceTime) {
    return `${portTime} ${portName}`;
  }
  return `${portTime} ${portName} · ${deviceTime} your time`;
}
