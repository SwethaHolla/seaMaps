import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GroupSummary } from '../api/types';
import { makeUser, renderWithAuth } from '../test/auth';
import { jsonResponse } from '../test/http';
import { GroupsPage } from './GroupsPage';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeGroup(overrides: Partial<GroupSummary> = {}): GroupSummary {
  return {
    id: 21,
    port_id: 1,
    owner_id: 2,
    name: 'Rotterdam Cafe Crawl',
    description: null,
    meetup_at: null,
    created_at: '2026-01-01T00:00:00.000Z',
    member_count: 2,
    is_member: true,
    ...overrides,
  };
}

const GROUPS: GroupSummary[] = [
  makeGroup(),
  makeGroup({
    id: 22,
    name: 'Harbour Walk',
    description: 'A walk along the docks.',
    member_count: 2,
    is_member: false,
  }),
];

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('GroupsPage', () => {
  it('prompts for a next port when none is set', () => {
    renderWithAuth(<GroupsPage />, { user: makeUser({ nextPortId: null }) });

    expect(screen.getByRole('heading', { name: 'Groups' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Choose your next port' })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('lists groups and creates a new one', async () => {
    const user = userEvent.setup();
    const created = makeGroup({
      id: 99,
      owner_id: 1,
      name: 'Dock Walk',
      description: 'Evening walk',
      member_count: 1,
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/groups?portId=1') {
        return jsonResponse(200, { groups: GROUPS });
      }
      if (url === '/api/groups' && init?.method === 'POST') {
        return jsonResponse(201, { group: created });
      }
      return jsonResponse(500, { error: `Unexpected request: ${url}` });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithAuth(<GroupsPage />, { user: makeUser({ nextPortId: 1 }) });

    const firstCard = (
      await screen.findByRole('link', { name: 'Rotterdam Cafe Crawl' })
    ).closest('article');
    expect(firstCard).not.toBeNull();
    expect(within(firstCard as HTMLElement).getByText('2 members')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Name'), 'Dock Walk');
    await user.type(screen.getByLabelText(/Description/), 'Evening walk');
    fireEvent.change(screen.getByLabelText('Date'), {
      target: { value: '2026-06-01' },
    });
    await user.selectOptions(screen.getByLabelText('Time'), '18:00');
    await user.click(screen.getByRole('button', { name: 'Create group' }));

    expect(await screen.findByRole('link', { name: 'Dock Walk' })).toBeInTheDocument();

    const call = fetchMock.mock.calls.find(
      ([url, init]) => String(url) === '/api/groups' && init?.method === 'POST',
    );
    expect(call).toBeDefined();
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({
      portId: 1,
      name: 'Dock Walk',
      description: 'Evening walk',
      meetupAt: new Date('2026-06-01T18:00').toISOString(),
    });
  });

  it('joins optimistically and rolls back on error', async () => {
    const user = userEvent.setup();
    const join = deferred<Response>();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === '/api/groups?portId=1') {
          return jsonResponse(200, { groups: GROUPS });
        }
        if (url === '/api/groups/22/members' && init?.method === 'POST') {
          return join.promise;
        }
        return jsonResponse(500, { error: `Unexpected request: ${url}` });
      }),
    );

    renderWithAuth(<GroupsPage />, { user: makeUser({ nextPortId: 1 }) });

    const card = (await screen.findByRole('link', { name: 'Harbour Walk' })).closest('article');
    expect(card).not.toBeNull();
    const scope = within(card as HTMLElement);

    await user.click(scope.getByRole('button', { name: 'Join' }));

    expect(scope.getByRole('button', { name: 'Joined' })).toHaveAttribute('aria-busy', 'true');
    expect(scope.getByText('3 members')).toBeInTheDocument();

    join.reject(new Error('Network down'));

    expect(
      await screen.findByText('Could not update your membership.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(scope.getByRole('button', { name: 'Join' })).toBeInTheDocument());
    expect(scope.getByText('2 members')).toBeInTheDocument();
  });

  it('leaves optimistically and keeps the new state on success', async () => {
    const user = userEvent.setup();
    const leave = deferred<Response>();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === '/api/groups?portId=1') {
          return jsonResponse(200, { groups: GROUPS });
        }
        if (url === '/api/groups/21/members' && init?.method === 'DELETE') {
          return leave.promise;
        }
        return jsonResponse(500, { error: `Unexpected request: ${url}` });
      }),
    );

    renderWithAuth(<GroupsPage />, { user: makeUser({ nextPortId: 1 }) });

    const card = (
      await screen.findByRole('link', { name: 'Rotterdam Cafe Crawl' })
    ).closest('article');
    expect(card).not.toBeNull();
    const scope = within(card as HTMLElement);

    await user.click(scope.getByRole('button', { name: 'Joined' }));

    expect(scope.getByRole('button', { name: 'Join' })).toBeInTheDocument();
    expect(scope.getByText('1 member')).toBeInTheDocument();

    leave.resolve(jsonResponse(204, null));

    await waitFor(() => expect(scope.getByText('1 member')).toBeInTheDocument());
    expect(scope.getByRole('button', { name: 'Join' })).toBeInTheDocument();
  });
});
