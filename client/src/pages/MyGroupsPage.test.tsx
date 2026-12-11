import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MyGroup } from '../api/types';
import { MyGroupsContext } from '../mygroups/context';
import type { MyGroupsContextValue } from '../mygroups/types';
import { MyGroupsPage } from './MyGroupsPage';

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

function renderPage(value: Partial<MyGroupsContextValue>) {
  const context: MyGroupsContextValue = {
    groups: [],
    totalUnread: 0,
    loaded: true,
    refresh: vi.fn(),
    ...value,
  };

  return render(
    <MemoryRouter>
      <MyGroupsContext.Provider value={context}>
        <MyGroupsPage />
      </MyGroupsContext.Provider>
    </MemoryRouter>,
  );
}

function chatLinks() {
  return screen
    .getAllByRole('link')
    .filter((link) => link.getAttribute('href')?.startsWith('/groups/'));
}

afterEach(() => {
  cleanup();
});

describe('MyGroupsPage', () => {
  it('lists groups by most recent message with port, unread badge and preview', () => {
    const older = makeGroup({
      id: 1,
      name: 'Old Group',
      lastMessage: {
        id: 3,
        senderName: 'Alex',
        body: 'Morning walk',
        createdAt: '2026-01-01T08:00:00.000Z',
      },
    });
    const newer = makeGroup({
      id: 2,
      name: 'New Group',
      portName: 'Singapore',
      portTimezone: 'Asia/Singapore',
      unreadCount: 150,
      meetupAt: '2026-03-01T10:00:00.000Z',
      lastMessage: {
        id: 9,
        senderName: 'Priya',
        body: 'See you at the gangway',
        createdAt: '2026-01-02T08:00:00.000Z',
      },
    });

    renderPage({ groups: [older, newer], totalUnread: 150 });

    const links = chatLinks();
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute('href', '/groups/2?tab=chat');

    const firstRow = within(links[0]);
    expect(firstRow.getByText('New Group')).toBeInTheDocument();
    expect(firstRow.getByText('Singapore')).toBeInTheDocument();
    expect(firstRow.getByText('99+')).toBeInTheDocument();
    expect(firstRow.getByText(/See you at the gangway/)).toBeInTheDocument();
    expect(firstRow.getByText(/Asia\/Singapore/)).toBeInTheDocument();

    expect(links[1]).toHaveAttribute('href', '/groups/1?tab=chat');
  });

  it('links to the groups list when no groups have been joined', () => {
    renderPage({ groups: [] });

    expect(screen.getByText(/haven't joined any groups yet/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse groups' })).toHaveAttribute('href', '/groups');
  });
});
