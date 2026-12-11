import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GroupMember, GroupSummary, PlaceBase } from '../api/types';
import { makeUser, renderWithAuth } from '../test/auth';
import { jsonResponse } from '../test/http';
import { GroupDetailPage } from './GroupDetailPage';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const MEETUP = '2026-06-01T12:00:00.000Z';

function makeGroup(overrides: Partial<GroupSummary> = {}): GroupSummary {
  return {
    id: 31,
    port_id: 1,
    owner_id: 2,
    name: 'Rotterdam Cafe Crawl',
    description: 'Coffee and snacks near the terminal.',
    meetup_at: MEETUP,
    created_at: '2026-01-01T00:00:00.000Z',
    member_count: 1,
    is_member: false,
    ...overrides,
  };
}

const ALEX: GroupMember = { id: 2, name: 'Alex', vessel: 'MV Test' };
const VIEWER: GroupMember = { id: 1, name: 'Demo Crew', vessel: 'MV Horizon' };

const PLACES: PlaceBase[] = [
  {
    id: 11,
    osm_id: 'osm-11',
    port_id: 1,
    name: 'Near Cafe',
    category: 'cafe',
    lat: 0.01,
    lng: 0,
    address: null,
    opening_hours: null,
    fetched_at: '2026-01-01T00:00:00.000Z',
  },
];

function detailResponse(group: GroupSummary, members: GroupMember[]) {
  return jsonResponse(200, { group, members, places: PLACES });
}

function renderGroup() {
  return renderWithAuth(
    <Routes>
      <Route path="/groups/:id" element={<GroupDetailPage />} />
      <Route path="/groups" element={<h1>Groups</h1>} />
    </Routes>,
    { route: '/groups/31', user: makeUser({ id: 1, name: 'Demo Crew', vessel: 'MV Horizon' }) },
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('GroupDetailPage', () => {
  it('shows details, local meetup time, members and planned places', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => detailResponse(makeGroup(), [ALEX])),
    );

    renderGroup();

    expect(
      await screen.findByRole('heading', { name: 'Rotterdam Cafe Crawl' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Coffee and snacks near the terminal.')).toBeInTheDocument();

    const expectedMeetup = new Date(MEETUP).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    expect(screen.getByText(expectedMeetup)).toBeInTheDocument();
    expect(screen.getByText('(your local time)')).toBeInTheDocument();

    expect(screen.getByRole('link', { name: 'Alex' })).toHaveAttribute('href', '/crew/2');
    expect(screen.getByRole('link', { name: 'Near Cafe' })).toHaveAttribute('href', '/places/11');
    expect(screen.getByText('Cafes')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Join group' })).toBeInTheDocument();
  });

  it('joins optimistically and rolls back on error', async () => {
    const user = userEvent.setup();
    const join = deferred<Response>();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === '/api/groups/31') {
          return detailResponse(makeGroup(), [ALEX]);
        }
        if (url === '/api/groups/31/members' && init?.method === 'POST') {
          return join.promise;
        }
        return jsonResponse(500, { error: `Unexpected request: ${url}` });
      }),
    );

    renderGroup();

    await user.click(await screen.findByRole('button', { name: 'Join group' }));

    expect(screen.getByRole('button', { name: 'Leave group' })).toBeInTheDocument();
    expect(screen.getByText('2 members')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Demo Crew' })).toHaveAttribute('href', '/crew/1');

    join.reject(new Error('Network down'));

    expect(
      await screen.findByText('Could not update your membership.'),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Join group' })).toBeInTheDocument(),
    );
    expect(screen.getByText('1 member')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Demo Crew' })).not.toBeInTheDocument();
  });

  it('leaves optimistically and rolls back on error', async () => {
    const user = userEvent.setup();
    const leave = deferred<Response>();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === '/api/groups/31') {
          return detailResponse(makeGroup({ is_member: true, member_count: 2 }), [
            ALEX,
            VIEWER,
          ]);
        }
        if (url === '/api/groups/31/members' && init?.method === 'DELETE') {
          return leave.promise;
        }
        return jsonResponse(500, { error: `Unexpected request: ${url}` });
      }),
    );

    renderGroup();

    await user.click(await screen.findByRole('button', { name: 'Leave group' }));

    expect(screen.getByRole('button', { name: 'Join group' })).toBeInTheDocument();
    expect(screen.getByText('1 member')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Demo Crew' })).not.toBeInTheDocument();

    leave.reject(new Error('Network down'));

    expect(
      await screen.findByText('Could not update your membership.'),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Leave group' })).toBeInTheDocument(),
    );
    expect(screen.getByText('2 members')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Demo Crew' })).toHaveAttribute('href', '/crew/1');
  });

  it('lets the owner edit and delete the group with confirmation', async () => {
    const user = userEvent.setup();
    const ownerGroup = makeGroup({
      owner_id: 1,
      is_member: true,
      member_count: 1,
    });
    const renamed = { ...ownerGroup, name: 'Renamed Crawl' };
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url === '/api/groups/31' && method === 'GET') {
        return detailResponse(ownerGroup, [VIEWER]);
      }
      if (url === '/api/groups/31' && method === 'PATCH') {
        return jsonResponse(200, { group: renamed });
      }
      if (url === '/api/groups/31' && method === 'DELETE') {
        return jsonResponse(204, null);
      }
      return jsonResponse(500, { error: `Unexpected request: ${method} ${url}` });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderGroup();

    expect(
      await screen.findByRole('heading', { name: 'Rotterdam Cafe Crawl' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Leave group' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Edit group' }));

    const nameInput = screen.getByLabelText('Name');
    expect(nameInput).toHaveValue('Rotterdam Cafe Crawl');
    await user.clear(nameInput);
    await user.type(nameInput, 'Renamed Crawl');
    fireEvent.change(screen.getByLabelText('Date'), {
      target: { value: '2026-06-02' },
    });
    await user.selectOptions(screen.getByLabelText('Time'), '19:00');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByRole('heading', { name: 'Renamed Crawl' })).toBeInTheDocument();
    expect(screen.getByText('Group updated.')).toBeInTheDocument();

    const patchCall = fetchMock.mock.calls.find(
      ([url, init]) => String(url) === '/api/groups/31' && init?.method === 'PATCH',
    );
    expect(patchCall).toBeDefined();
    const patchBody = JSON.parse(String(patchCall?.[1]?.body));
    expect(patchBody.name).toBe('Renamed Crawl');
    expect(patchBody.meetupAt).toBe(new Date('2026-06-02T19:00').toISOString());

    await user.click(screen.getByRole('button', { name: 'Delete group' }));

    const dialog = screen.getByRole('dialog', { name: 'Delete this group?' });
    expect(dialog).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Delete group' }));
    await user.click(screen.getByRole('button', { name: 'Confirm delete' }));

    expect(await screen.findByRole('heading', { name: 'Groups' })).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) => String(url) === '/api/groups/31' && init?.method === 'DELETE',
      ),
    ).toBe(true);
  });
});
