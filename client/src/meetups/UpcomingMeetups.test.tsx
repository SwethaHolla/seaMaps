import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MyGroup } from '../api/types';
import { UpcomingMeetupsList } from './UpcomingMeetups';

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

function renderList(groups: MyGroup[]) {
  return render(
    <MemoryRouter>
      <UpcomingMeetupsList groups={groups} />
    </MemoryRouter>,
  );
}

const NOW = new Date('2026-06-01T12:00:00.000Z');

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('UpcomingMeetupsList', () => {
  it('lists happening and upcoming meetups in order with countdowns', () => {
    renderList([
      makeGroup({ id: 1, name: 'Far Future', meetupAt: '2026-06-01T14:15:00.000Z' }),
      makeGroup({ id: 2, name: 'Already Started', meetupAt: '2026-06-01T11:30:00.000Z' }),
      makeGroup({ id: 3, name: 'Soon', meetupAt: '2026-06-01T13:00:00.000Z' }),
      makeGroup({ id: 4, name: 'Long Gone', meetupAt: '2026-06-01T09:00:00.000Z' }),
      makeGroup({ id: 5, name: 'No Meetup', meetupAt: null }),
    ]);

    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(3);

    expect(within(items[0]).getByText('Already Started')).toBeInTheDocument();
    expect(within(items[0]).getByText('Happening now')).toBeInTheDocument();
    expect(within(items[0]).getByRole('link')).toHaveAttribute('href', '/groups/2');

    expect(within(items[1]).getByText('Soon')).toBeInTheDocument();
    expect(within(items[1]).getByText('in 1h')).toBeInTheDocument();
    expect(within(items[2]).getByText('in 2h 15m')).toBeInTheDocument();

    expect(screen.queryByText('Long Gone')).not.toBeInTheDocument();
    expect(screen.queryByText('No Meetup')).not.toBeInTheDocument();
  });

  it('shows the port name and port-local time', () => {
    renderList([makeGroup({ meetupAt: '2026-06-01T13:00:00.000Z' })]);

    expect(screen.getByText('Rotterdam')).toBeInTheDocument();
    expect(screen.getByText(/15:00 Rotterdam/)).toBeInTheDocument();
  });

  it('prompts to join a group when nothing is scheduled', () => {
    renderList([makeGroup({ meetupAt: null })]);

    expect(screen.getByText(/No upcoming meetups/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'join a group' })).toHaveAttribute('href', '/groups');
  });
});
