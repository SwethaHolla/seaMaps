import { describe, expect, it } from 'vitest';
import type { MyGroup, MyGroupLastMessage } from '../api/types';
import { buildGroupNotifications } from './notifications';

const CREATED_AT = '2026-01-01T00:00:00.000Z';

function lastMessage(
  id: number,
  senderName: string,
  body = 'See you at the gangway',
): MyGroupLastMessage {
  return { id, senderName, body, createdAt: CREATED_AT };
}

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

const OPTIONS = { currentUserName: 'Demo Crew', activeGroupId: null };

describe('buildGroupNotifications', () => {
  it('stays silent on the first load', () => {
    const next = makeGroup({ unreadCount: 1, lastMessage: lastMessage(5, 'Alex') });

    expect(buildGroupNotifications(null, [next], OPTIONS)).toEqual([]);
  });

  it('stays silent for my own messages', () => {
    const previous = makeGroup({ lastMessage: lastMessage(4, 'Alex') });
    const next = makeGroup({
      unreadCount: 1,
      lastMessage: lastMessage(5, OPTIONS.currentUserName),
    });

    expect(buildGroupNotifications([previous], [next], OPTIONS)).toEqual([]);
  });

  it('stays silent for the group chat that is open', () => {
    const previous = makeGroup({ lastMessage: lastMessage(4, 'Alex') });
    const next = makeGroup({
      unreadCount: 1,
      lastMessage: lastMessage(5, 'Alex'),
    });

    expect(
      buildGroupNotifications([previous], [next], { ...OPTIONS, activeGroupId: 1 }),
    ).toEqual([]);
  });

  it('announces a single new message with sender and preview', () => {
    const previous = makeGroup({ lastMessage: lastMessage(4, 'Alex') });
    const next = makeGroup({
      unreadCount: 1,
      lastMessage: lastMessage(5, 'Priya', 'Anyone up for coffee?'),
    });

    expect(buildGroupNotifications([previous], [next], OPTIONS)).toEqual([
      { groupId: 1, message: 'Priya in Cafe Crawl: Anyone up for coffee?' },
    ]);
  });

  it('batches several new messages in one group into one toast', () => {
    const previous = makeGroup({ unreadCount: 1, lastMessage: lastMessage(4, 'Alex') });
    const next = makeGroup({ unreadCount: 4, lastMessage: lastMessage(7, 'Alex') });

    expect(buildGroupNotifications([previous], [next], OPTIONS)).toEqual([
      { groupId: 1, message: '3 new messages in Cafe Crawl' },
    ]);
  });

  it('does nothing when the last message has not changed', () => {
    const previous = makeGroup({ unreadCount: 1, lastMessage: lastMessage(5, 'Alex') });
    const next = makeGroup({ unreadCount: 1, lastMessage: lastMessage(5, 'Alex') });

    expect(buildGroupNotifications([previous], [next], OPTIONS)).toEqual([]);
  });

  it('produces one notification per affected group', () => {
    const previous = [makeGroup({ id: 1, lastMessage: lastMessage(4, 'Alex') }), makeGroup({ id: 2 })];
    const next = [
      makeGroup({ id: 1, unreadCount: 1, lastMessage: lastMessage(5, 'Alex') }),
      makeGroup({ id: 2, name: 'Harbour Walk', unreadCount: 2, lastMessage: lastMessage(9, 'Jo') }),
    ];

    expect(buildGroupNotifications(previous, next, OPTIONS)).toEqual([
      { groupId: 1, message: 'Alex in Cafe Crawl: See you at the gangway' },
      { groupId: 2, message: '2 new messages in Harbour Walk' },
    ]);
  });
});
