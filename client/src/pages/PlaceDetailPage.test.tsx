import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GroupSummary, PlaceBase, Port } from '../api/types';
import { useChat } from '../chat/context';
import { renderWithAuth } from '../test/auth';
import { jsonResponse } from '../test/http';
import { PlaceDetailPage } from './PlaceDetailPage';

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: { children?: ReactNode }) => <div data-testid="map">{children}</div>,
  TileLayer: () => <div data-testid="tiles" />,
  Marker: () => <div data-testid="marker" />,
}));

vi.mock('leaflet', () => ({
  default: {
    divIcon: vi.fn(() => ({})),
  },
}));

const PORTS: Port[] = [
  { id: 1, name: 'Rotterdam', country: 'Netherlands', lat: 0, lng: 0 },
];

const PLACE: PlaceBase = {
  id: 5,
  osm_id: 'osm-5',
  port_id: 1,
  name: 'Near Cafe',
  category: 'cafe',
  lat: 0.01,
  lng: 0,
  address: '1 Dock Street',
  opening_hours: 'Mo-Su 09:00-22:00',
  fetched_at: '2026-01-01T00:00:00.000Z',
};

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

function ChatProbe() {
  const { isOpen, placeId } = useChat();
  return <p data-testid="chat-probe">{isOpen ? `open:${placeId}` : 'closed'}</p>;
}

function stubPlaceFetch() {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';

    if (url === '/api/places/5') {
      return jsonResponse(200, { place: PLACE });
    }
    if (url === '/api/ports') {
      return jsonResponse(200, { ports: PORTS });
    }
    if (url === '/api/groups?portId=1') {
      return jsonResponse(200, { groups: GROUPS });
    }
    if (url === '/api/groups/21/places' && method === 'POST') {
      return jsonResponse(204, null);
    }
    return jsonResponse(500, { error: `Unexpected request: ${method} ${url}` });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderPlace() {
  return renderWithAuth(
    <>
      <ChatProbe />
      <Routes>
        <Route path="/places/:id" element={<PlaceDetailPage />} />
      </Routes>
    </>,
    { route: '/places/5' },
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('PlaceDetailPage', () => {
  it('shows the place details, distance and my groups, and opens the assistant', async () => {
    const user = userEvent.setup();
    stubPlaceFetch();

    renderPlace();

    expect(await screen.findByRole('heading', { name: 'Near Cafe' })).toBeInTheDocument();
    expect(screen.getByText('Cafes')).toBeInTheDocument();
    expect(screen.getByText('1 Dock Street')).toBeInTheDocument();
    expect(screen.getByText('Mo-Su 09:00-22:00')).toBeInTheDocument();
    expect(await screen.findByText('1.1 km')).toBeInTheDocument();

    expect(
      await screen.findByRole('option', { name: 'Rotterdam Cafe Crawl' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Harbour Walk' })).not.toBeInTheDocument();

    expect(screen.getByTestId('chat-probe')).toHaveTextContent('closed');
    await user.click(screen.getByRole('button', { name: 'Ask SeaMaps about this' }));
    expect(screen.getByTestId('chat-probe')).toHaveTextContent('open:5');
  });

  it('adds the place to a chosen group', async () => {
    const user = userEvent.setup();
    const fetchMock = stubPlaceFetch();

    renderPlace();

    const select = await screen.findByRole('combobox', { name: 'Add to group' });
    await user.selectOptions(select, '21');
    await user.click(screen.getByRole('button', { name: 'Add to group' }));

    expect(await screen.findByText('Added to the group.')).toBeInTheDocument();

    const call = fetchMock.mock.calls.find(
      ([url, init]) => String(url) === '/api/groups/21/places' && init?.method === 'POST',
    );
    expect(call).toBeDefined();
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ placeId: 5 });
  });

  it('shows a not-found state for a missing place', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === '/api/places/5') {
          return jsonResponse(404, { error: 'Place not found' });
        }
        if (url === '/api/ports') {
          return jsonResponse(200, { ports: PORTS });
        }
        return jsonResponse(500, { error: `Unexpected request: ${url}` });
      }),
    );

    renderPlace();

    expect(await screen.findByRole('heading', { name: 'Place not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the map' })).toHaveAttribute('href', '/map');
  });
});
