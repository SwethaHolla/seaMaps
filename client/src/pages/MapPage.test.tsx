import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Place, Port, ShipPosition } from '../api/types';
import { AuthContext } from '../auth/context';
import type { AuthContextValue, AuthUser } from '../auth/types';
import { makeUser, renderWithAuth } from '../test/auth';
import { jsonResponse } from '../test/http';
import { MapPage } from './MapPage';

const { setView, fitBounds } = vi.hoisted(() => ({ setView: vi.fn(), fitBounds: vi.fn() }));

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: { children?: ReactNode }) => <div data-testid="map">{children}</div>,
  TileLayer: () => <div data-testid="tiles" />,
  Marker: ({ children, alt }: { children?: ReactNode; alt?: string }) => (
    <div data-testid={alt ?? 'marker'}>{children}</div>
  ),
  Polyline: () => <div data-testid="ship-arrow-line" />,
  Popup: ({ children }: { children?: ReactNode }) => <div data-testid="popup">{children}</div>,
  useMap: () => ({ setView, fitBounds }),
}));

vi.mock('leaflet', () => ({
  default: {
    divIcon: vi.fn(() => ({})),
  },
}));

const PORTS: Port[] = [
  { id: 1, name: 'Rotterdam', country: 'Netherlands', lat: 51.92, lng: 4.48 },
  { id: 2, name: 'Singapore', country: 'Singapore', lat: 1.26, lng: 103.84 },
];

function makePlace(
  id: number,
  name: string,
  category: string,
  distanceKm: number,
  portId = 1,
  lat = 51.92,
  lng = 4.48,
): Place {
  return {
    id,
    osm_id: `osm-${id}`,
    port_id: portId,
    name,
    category,
    lat,
    lng,
    address: null,
    opening_hours: null,
    fetched_at: '2026-01-01T00:00:00.000Z',
    distance_km: distanceKm,
  };
}

const PLACES: Place[] = [
  makePlace(11, 'Near Cafe', 'cafe', 0.2),
  makePlace(13, 'Dock Kitchen', 'restaurant', 0.4),
  makePlace(14, 'Harbour Bar', 'bar', 0.6),
  makePlace(15, 'Dock Market', 'supermarket', 0.9),
];

const SINGAPORE_PLACES: Place[] = [
  makePlace(21, 'Marina Cafe', 'cafe', 0.3, 2, 1.26, 103.84),
];

const SHIP: ShipPosition = {
  mmsi: '123456789',
  name: 'MV Horizon',
  lat: 51.95,
  lng: 4.5,
  sog: 12.4,
  cog: 86.7,
  heading: 87,
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const NEARBY_SHIPS: ShipPosition[] = [
  {
    mmsi: '222222222',
    name: 'Dock Runner',
    lat: 51.93,
    lng: 4.49,
    sog: 0,
    cog: null,
    heading: 45,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    mmsi: '333333333',
    name: 'Harbour Tug',
    lat: 51.91,
    lng: 4.47,
    sog: 3.2,
    cog: 180,
    heading: 180,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

function stubMapFetch(ship: ShipPosition | null = SHIP) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === '/api/ports') {
      return jsonResponse(200, { ports: PORTS });
    }
    if (url === '/api/places?portId=1&limit=200') {
      return jsonResponse(200, { places: PLACES });
    }
    if (url === '/api/places?portId=2&limit=200') {
      return jsonResponse(200, { places: SINGAPORE_PLACES });
    }
    const categoryMatch = /^\/api\/places\?portId=(\d+)&limit=200&category=([^&]+)$/.exec(url);
    if (categoryMatch) {
      const portId = Number(categoryMatch[1]);
      const category = decodeURIComponent(categoryMatch[2]);
      const source = portId === 2 ? SINGAPORE_PLACES : PLACES;
      return jsonResponse(200, {
        places: source.filter((place) => place.category === category),
      });
    }
    if (url === '/api/places/refresh' && init?.method === 'POST') {
      return jsonResponse(200, { places: PLACES });
    }
    if (url === '/api/ports/1/vessels') {
      return jsonResponse(200, { vessels: NEARBY_SHIPS });
    }
    if (url === '/api/ports/2/vessels') {
      return jsonResponse(200, { vessels: [] });
    }
    if (url === '/api/me/ship') {
      return jsonResponse(200, { ship });
    }
    const mmsiMatch = /^\/api\/vessels\/(\d{9})$/.exec(url);
    if (mmsiMatch) {
      const nearby = NEARBY_SHIPS.find((vessel) => vessel.mmsi === mmsiMatch[1]);
      return jsonResponse(200, {
        ship: nearby ?? { ...SHIP, mmsi: mmsiMatch[1], name: 'AIS Vessel' },
      });
    }
    return jsonResponse(500, { error: `Unexpected request: ${url}` });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function StatefulMap({ initialUser }: { initialUser: AuthUser }) {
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
        <MapPage />
      </AuthContext.Provider>
    </MemoryRouter>
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setView.mockReset();
  fitBounds.mockReset();
  Reflect.deleteProperty(window.navigator, 'geolocation');
});

describe('MapPage', () => {
  it('shows a prompt when no next port is set', async () => {
    stubMapFetch();

    renderWithAuth(<MapPage />, { user: makeUser({ nextPortId: null }) });

    expect(await screen.findByRole('heading', { name: 'Map' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Next port' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to home' })).toHaveAttribute('href', '/');
  });

  it('lets the user pick another port and repopulates the map', async () => {
    const user = userEvent.setup();
    const fetchMock = stubMapFetch();

    render(<StatefulMap initialUser={makeUser({ nextPortId: 1, vesselMmsi: null })} />);

    await screen.findByRole('heading', { name: 'Rotterdam' });

    const input = screen.getByRole('combobox', { name: 'Next port' });
    await user.clear(input);
    await user.type(input, 'Singapore');
    await user.click(screen.getByRole('button', { name: 'Load this port' }));

    expect(await screen.findByRole('heading', { name: 'Singapore' })).toBeInTheDocument();
    expect(await screen.findByText('Marina Cafe')).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([url]) => String(url) === '/api/places?portId=2&limit=200'),
    ).toBe(true);
    expect(
      fetchMock.mock.calls.some(([url]) => String(url) === '/api/ports/2/vessels'),
    ).toBe(true);
  });

  it('plots the port and places and filters by category', async () => {
    const user = userEvent.setup();
    const fetchMock = stubMapFetch();

    renderWithAuth(<MapPage />, { user: makeUser({ nextPortId: 1 }) });

    expect(await screen.findByRole('heading', { name: 'Rotterdam' })).toBeInTheDocument();
    expect(await screen.findByText('Near Cafe')).toBeInTheDocument();
    expect(screen.getByText('Harbour Bar')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Bars' }));

    expect(screen.getByRole('button', { name: 'Bars' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Harbour Bar')).toBeInTheDocument();
    expect(screen.queryByText('Near Cafe')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View place' })).toHaveAttribute('href', '/places/14');
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url]) => String(url) === '/api/places?portId=1&limit=200&category=bar',
        ),
      ).toBe(true),
    );
  });

  it('falls back to the port when location is denied', async () => {
    const user = userEvent.setup();
    const getCurrentPosition = vi.fn(
      (
        _success: PositionCallback,
        error?: PositionErrorCallback | null,
      ) => {
        error?.({ code: 1 } as GeolocationPositionError);
      },
    );
    Object.defineProperty(window.navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });
    stubMapFetch();

    renderWithAuth(<MapPage />, { user: makeUser({ nextPortId: 1 }) });

    await screen.findByRole('heading', { name: 'Rotterdam' });
    await user.click(screen.getByRole('button', { name: 'Locate me' }));

    expect(getCurrentPosition).toHaveBeenCalled();
    expect(await screen.findByText(/showing the port instead/i)).toBeInTheDocument();
    expect(setView).toHaveBeenCalledWith([51.92, 4.48], 14);
  });

  it('shows place details in a bottom panel when a place is selected', async () => {
    const user = userEvent.setup();
    stubMapFetch();

    renderWithAuth(<MapPage />, { user: makeUser({ nextPortId: 1 }) });

    await screen.findByRole('heading', { name: 'Rotterdam' });
    const detailsButtons = screen.getAllByRole('button', { name: 'Show details' });
    await user.click(detailsButtons[0]);

    expect(screen.getByRole('heading', { name: 'Near Cafe' })).toBeInTheDocument();
    expect(screen.getByText('Cafes', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText('From port').nextElementSibling).toHaveTextContent('0.2 km');
    expect(screen.getByRole('link', { name: 'View on Google Maps' })).toHaveAttribute(
      'href',
      'https://www.google.com/maps/search/?api=1&query=51.92,4.48',
    );

    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('heading', { name: 'Near Cafe' })).not.toBeInTheDocument();
  });

  it('looks for new places when asked', async () => {
    const user = userEvent.setup();
    const fetchMock = stubMapFetch();

    renderWithAuth(<MapPage />, { user: makeUser({ nextPortId: 1 }) });

    await screen.findByRole('heading', { name: 'Rotterdam' });

    await user.click(screen.getByRole('button', { name: 'Find more places' }));

    await waitFor(() => {
      const refreshed = fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input) === '/api/places/refresh' &&
          (init as RequestInit | undefined)?.method === 'POST',
      );
      expect(refreshed).toBe(true);
    });
  });

  it('shows the ship position and can center on it', async () => {
    const user = userEvent.setup();
    stubMapFetch();

    renderWithAuth(<MapPage />, {
      user: makeUser({ nextPortId: 1, vesselMmsi: '123456789' }),
    });

    await screen.findByRole('heading', { name: 'Rotterdam' });

    expect((await screen.findAllByText(/MMSI 123456789/)).length).toBeGreaterThan(0);
    expect(screen.getByText(/was 3\.6 km from Rotterdam/)).toBeInTheDocument();
    expect(screen.getByTestId('ship-arrow-line')).toBeInTheDocument();
    expect(screen.queryByTestId('ship-pointer')).not.toBeInTheDocument();
    expect(screen.getAllByText(/Last position/).length).toBeGreaterThan(0);
    expect(fitBounds).toHaveBeenCalledWith(
      [
        [51.92, 4.48],
        [51.95, 4.5],
      ],
      { padding: [48, 48], maxZoom: 13 },
    );

    await user.click(screen.getByRole('button', { name: 'Center on ship' }));

    expect(setView).toHaveBeenCalledWith([51.95, 4.5], 10);
  });

  it('explains when the ship has no stored AIS position and can refresh', async () => {
    const user = userEvent.setup();
    const fetchMock = stubMapFetch(null);

    renderWithAuth(<MapPage />, {
      user: makeUser({ nextPortId: 1, vesselMmsi: '244070504' }),
    });

    await screen.findByRole('heading', { name: 'Rotterdam' });

    expect(
      await screen.findByText(/No AIS position found for MMSI 244070504/),
    ).toBeInTheDocument();

    const shipRequests = () =>
      fetchMock.mock.calls.filter(([input]) => String(input) === '/api/me/ship').length;
    const before = shipRequests();

    await user.click(screen.getByRole('button', { name: 'Refresh ship' }));

    await waitFor(() => expect(shipRequests()).toBe(before + 1));
  });

  it('prefills the MMSI box and views any valid MMSI', async () => {
    const user = userEvent.setup();
    const fetchMock = stubMapFetch();

    renderWithAuth(<MapPage />, {
      user: makeUser({ nextPortId: 1, vesselMmsi: '123456789' }),
    });

    await screen.findByRole('heading', { name: 'Rotterdam' });
    const input = screen.getByLabelText('MMSI');
    expect(input).toHaveValue('123456789');

    await user.clear(input);
    await user.type(input, '123{enter}');
    expect(screen.getByRole('alert')).toHaveTextContent('MMSI must be 9 digits');

    await user.clear(input);
    await user.type(input, '444444444{enter}');

    expect((await screen.findAllByText(/MMSI 444444444/)).length).toBeGreaterThan(0);
    expect(
      fetchMock.mock.calls.some(([request]) => String(request) === '/api/vessels/444444444'),
    ).toBe(true);
  });

  it('shows nearby ships and selects one for viewing', async () => {
    const user = userEvent.setup();
    const fetchMock = stubMapFetch();

    renderWithAuth(<MapPage />, {
      user: makeUser({ nextPortId: 1, vesselMmsi: null }),
    });

    await screen.findByRole('heading', { name: 'Rotterdam' });

    expect(screen.getByTestId('Nearby ship 222222222')).toBeInTheDocument();
    expect(screen.getByText('Dock Runner')).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: 'View this ship' })[0]);

    expect(screen.getByLabelText('MMSI')).toHaveValue('222222222');
    expect((await screen.findAllByText(/MMSI 222222222/)).length).toBeGreaterThan(0);
    expect(
      fetchMock.mock.calls.some(([request]) => String(request) === '/api/vessels/222222222'),
    ).toBe(true);
  });

  it('shows how far the user is from the port and from a place', async () => {
    const user = userEvent.setup();
    Object.defineProperty(window.navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (success: PositionCallback) => {
          success({
            coords: { latitude: 51.93, longitude: 4.48 },
          } as GeolocationPosition);
        },
      },
    });
    stubMapFetch();

    renderWithAuth(<MapPage />, { user: makeUser({ nextPortId: 1 }) });

    await screen.findByRole('heading', { name: 'Rotterdam' });
    await user.click(screen.getByRole('button', { name: 'Locate me' }));

    expect(await screen.findByText(/You are 1\.1 km from Rotterdam\./)).toBeInTheDocument();

    const detailsButtons = screen.getAllByRole('button', { name: 'Show details' });
    await user.click(detailsButtons[0]);

    expect(screen.getByText('From you').nextElementSibling).toHaveTextContent('1.1 km');
  });
});
