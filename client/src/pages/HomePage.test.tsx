import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GroupSummary, Place, Port } from '../api/types';
import { AuthContext } from '../auth/context';
import type { AuthContextValue, AuthUser } from '../auth/types';
import { makeUser, renderWithAuth } from '../test/auth';
import { jsonResponse } from '../test/http';
import { HomePage } from './HomePage';

const PORTS: Port[] = [
  { id: 1, name: 'Rotterdam', country: 'Netherlands', lat: 51.92, lng: 4.48 },
  { id: 2, name: 'Singapore', country: 'Singapore', lat: 1.26, lng: 103.84 },
];

function makePlace(
  id: number,
  name: string,
  category: string,
  distanceKm: number,
  address: string | null = null,
  portId = 1,
): Place {
  return {
    id,
    osm_id: `osm-${id}`,
    port_id: portId,
    name,
    category,
    lat: 0,
    lng: 0,
    address,
    opening_hours: null,
    fetched_at: '2026-01-01T00:00:00.000Z',
    distance_km: distanceKm,
  };
}

const PLACES: Place[] = [
  makePlace(11, 'Near Cafe', 'cafe', 0.2, '1 Dock Street'),
  makePlace(12, 'Far Cafe', 'cafe', 0.9),
  makePlace(13, 'Dock Kitchen', 'restaurant', 0.4),
  makePlace(14, 'Harbour Bar', 'bar', 0.6),
];

function makeGroup(id: number, name: string, isMember: boolean, memberCount: number): GroupSummary {
  return {
    id,
    port_id: 1,
    owner_id: 1,
    name,
    description: null,
    meetup_at: null,
    created_at: '2026-01-01T00:00:00.000Z',
    member_count: memberCount,
    is_member: isMember,
  };
}

const GROUPS: GroupSummary[] = [
  makeGroup(21, 'Rotterdam Cafe Crawl', true, 3),
  makeGroup(22, 'Harbour Walk', false, 2),
];

function StatefulHome({ initialUser }: { initialUser: AuthUser }) {
  const [user, setUser] = useState(initialUser);
  const value: AuthContextValue = {
    user,
    status: 'authenticated',
    login: async () => user,
    signup: async () => user,
    logout: async () => undefined,
    updateMe: async (input) => {
      const next: AuthUser = {
        ...user,
        ...input,
        nextPortId: input.nextPortId !== undefined ? input.nextPortId : user.nextPortId,
      };
      setUser(next);
      return next;
    },
  };

  return (
    <MemoryRouter>
      <AuthContext.Provider value={value}>
        <HomePage />
      </AuthContext.Provider>
    </MemoryRouter>
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('HomePage', () => {
  it('shows the empty state when no next port is set', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === '/api/ports') {
        return jsonResponse(200, { ports: PORTS });
      }
      return jsonResponse(500, { error: 'Unexpected request' });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithAuth(<HomePage />, { user: makeUser({ nextPortId: null }) });

    expect(await screen.findByText(/No next port yet/i)).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Next port' })).toBeInTheDocument();
    expect(screen.getByText(/Set your next port above/i)).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => String(url).startsWith('/api/places'))).toBe(false);
    expect(fetchMock.mock.calls.some(([url]) => String(url).startsWith('/api/groups'))).toBe(false);
  });

  it('groups the nearest places by category and shows my groups', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/ports') {
        return jsonResponse(200, { ports: PORTS });
      }
      if (url === '/api/places?portId=1&limit=6') {
        return jsonResponse(200, { places: PLACES });
      }
      if (url === '/api/groups?portId=1') {
        return jsonResponse(200, { groups: GROUPS });
      }
      return jsonResponse(500, { error: `Unexpected request: ${url}` });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithAuth(<HomePage />, { user: makeUser({ nextPortId: 1 }) });

    expect(await screen.findByRole('heading', { name: 'Cafes' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Restaurants' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Bars' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Near Cafe/ })).toHaveAttribute('href', '/places/11');
    expect(screen.getByRole('link', { name: /Dock Kitchen/ })).toHaveAttribute('href', '/places/13');

    expect(await screen.findByText('Rotterdam Cafe Crawl')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Rotterdam Cafe Crawl/ })).toHaveAttribute(
      'href',
      '/groups/21',
    );
    expect(screen.queryByText('Harbour Walk')).not.toBeInTheDocument();
  });

  it('saves a new next port from the picker', async () => {
    const user = userEvent.setup();
    const updateMe = vi.fn(async () => makeUser({ nextPortId: 2 }));
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === '/api/ports') {
        return jsonResponse(200, { ports: PORTS });
      }
      return jsonResponse(500, { error: 'Unexpected request' });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithAuth(<HomePage />, {
      user: makeUser({ nextPortId: null }),
      value: { updateMe },
    });

    const input = await screen.findByRole('combobox', { name: 'Next port' });
    await user.type(input, 'Singapore');
    await user.click(screen.getByRole('button', { name: 'Set next port' }));

    expect(updateMe).toHaveBeenCalledWith({ nextPortId: 2 });
  });

  it('reloads the port data after typing a new port', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/ports') {
        return jsonResponse(200, { ports: PORTS });
      }
      if (url === '/api/places?portId=1&limit=6') {
        return jsonResponse(200, { places: PLACES });
      }
      if (url === '/api/groups?portId=1') {
        return jsonResponse(200, { groups: GROUPS });
      }
      if (url === '/api/places?portId=2&limit=6') {
        return jsonResponse(200, {
          places: [makePlace(31, 'Marina Cafe', 'cafe', 0.1, null, 2)],
        });
      }
      if (url === '/api/groups?portId=2') {
        return jsonResponse(200, { groups: [] });
      }
      return jsonResponse(500, { error: `Unexpected request: ${url}` });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<StatefulHome initialUser={makeUser({ nextPortId: 1 })} />);

    expect(await screen.findByText('Near Cafe')).toBeInTheDocument();

    const input = screen.getByRole('combobox', { name: 'Next port' });
    await user.clear(input);
    await user.type(input, 'Singapore');
    await user.click(screen.getByRole('button', { name: 'Set next port' }));

    expect(await screen.findByText('Singapore', { selector: 'p.text-2xl' })).toBeInTheDocument();
    expect(await screen.findByText('Marina Cafe')).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([url]) => String(url) === '/api/places?portId=2&limit=6'),
    ).toBe(true);
    expect(
      fetchMock.mock.calls.some(([url]) => String(url) === '/api/groups?portId=2'),
    ).toBe(true);
  });
});
