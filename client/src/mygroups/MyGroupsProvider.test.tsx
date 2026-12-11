import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MyGroup, MyGroupLastMessage } from '../api/types';
import { AuthContext } from '../auth/context';
import type { AuthContextValue } from '../auth/types';
import { makeUser } from '../test/auth';
import { jsonResponse } from '../test/http';
import { MyGroupsProvider } from './MyGroupsProvider';
import { useMyGroups } from './context';

function lastMessage(
  id: number,
  senderName: string,
  body = 'See you at the gangway',
): MyGroupLastMessage {
  return { id, senderName, body, createdAt: '2026-01-01T00:00:00.000Z' };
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

function Probe() {
  const { groups, totalUnread, loaded, refresh } = useMyGroups();

  return (
    <div>
      <span data-testid="loaded">{loaded ? 'yes' : 'no'}</span>
      <span data-testid="total">{totalUnread}</span>
      <span data-testid="names">{groups.map((group) => group.name).join(',')}</span>
      <button type="button" onClick={refresh}>
        refresh
      </button>
    </div>
  );
}

function renderProvider(route = '/') {
  const auth: AuthContextValue = {
    user: makeUser({ id: 1, name: 'Demo Crew' }),
    status: 'authenticated',
    login: vi.fn(),
    signup: vi.fn(),
    logout: vi.fn(),
    updateMe: vi.fn(),
  };

  return render(
    <MemoryRouter initialEntries={[route]}>
      <AuthContext.Provider value={auth}>
        <MyGroupsProvider>
          <Probe />
        </MyGroupsProvider>
      </AuthContext.Provider>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('MyGroupsProvider', () => {
  it('loads groups and the total unread count without toasting on the first load', async () => {
    const groups = [
      makeGroup({ id: 1, unreadCount: 2, lastMessage: lastMessage(5, 'Alex') }),
      makeGroup({ id: 2, name: 'Harbour Walk', unreadCount: 1 }),
    ];
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(200, { groups })));

    renderProvider();

    await waitFor(() => expect(screen.getByTestId('total')).toHaveTextContent('3'));
    expect(screen.getByTestId('loaded')).toHaveTextContent('yes');
    expect(screen.getByTestId('names')).toHaveTextContent('Cafe Crawl,Harbour Walk');
    expect(screen.queryByText(/Alex in Cafe Crawl/)).not.toBeInTheDocument();
  });

  it('toasts when a new message arrives on a later poll', async () => {
    const user = userEvent.setup();
    let groups = [makeGroup({ lastMessage: lastMessage(5, 'Alex') })];
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(200, { groups })));

    renderProvider();
    await waitFor(() => expect(screen.getByTestId('total')).toHaveTextContent('0'));

    groups = [
      makeGroup({
        unreadCount: 1,
        lastMessage: lastMessage(6, 'Alex', 'New plan for tonight'),
      }),
    ];
    await user.click(screen.getByRole('button', { name: 'refresh' }));

    expect(
      await screen.findByText('Alex in Cafe Crawl: New plan for tonight'),
    ).toBeInTheDocument();
  });

  it('stays silent when the new message is mine', async () => {
    const user = userEvent.setup();
    let groups = [makeGroup({ lastMessage: lastMessage(5, 'Alex') })];
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(200, { groups })));

    renderProvider();
    await waitFor(() => expect(screen.getByTestId('total')).toHaveTextContent('0'));

    groups = [makeGroup({ unreadCount: 1, lastMessage: lastMessage(6, 'Demo Crew') })];
    await user.click(screen.getByRole('button', { name: 'refresh' }));

    await waitFor(() => expect(screen.getByTestId('total')).toHaveTextContent('1'));
    expect(screen.queryByText(/in Cafe Crawl/)).not.toBeInTheDocument();
  });

  it('stays silent for the chat that is currently open', async () => {
    const user = userEvent.setup();
    let groups = [makeGroup({ lastMessage: lastMessage(5, 'Alex') })];
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(200, { groups })));

    renderProvider('/groups/1?tab=chat');
    await waitFor(() => expect(screen.getByTestId('total')).toHaveTextContent('0'));

    groups = [makeGroup({ unreadCount: 1, lastMessage: lastMessage(6, 'Alex') })];
    await user.click(screen.getByRole('button', { name: 'refresh' }));

    await waitFor(() => expect(screen.getByTestId('total')).toHaveTextContent('1'));
    expect(screen.queryByText(/in Cafe Crawl/)).not.toBeInTheDocument();
  });
});
