import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Place, Port, ShipPosition } from '../api/types';
import { makeUser, renderWithAuth } from '../test/auth';
import { jsonResponse } from '../test/http';
import { MapPage } from './MapPage';

const { setView, fitBounds } = vi.hoisted(() => ({ setView: vi.fn(), fitBounds: vi.fn() }));

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: { children?: ReactNode }) => <div data-testid="map">{children}</div>,
  TileLayer: () => <div data-testid="tiles" />,
  Marker: ({ children, alt }: { children?: ReactNode; alt?: string }) => (
    <div data-testid={alt === 'Ship direction' ? 'ship-pointer' : 'marker'}>{children}</div>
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
];

function makePlace(
  id: number,
  name: string,
  category: string,
  distanceKm: number,
): Place {
  return {
    id,
    osm_id: `osm-${id}`,
    port_id: 1,
    name,
    category,
    lat: 51.92,
    lng: 4.48,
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

function stubMapFetch(ship: ShipPosition | null = SHIP) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === '/api/ports') {
      return jsonResponse(200, { ports: PORTS });
    }
    if (url === '/api/places?portId=1&limit=200') {
      return jsonResponse(200, { places: PLACES });
    }
    if (url === '/api/me/ship') {
      return jsonResponse(200, { ship });
    }
    return jsonResponse(500, { error: `Unexpected request: ${url}` });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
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
    expect(screen.getByRole('link', { name: 'Choose your next port' })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('plots the port and places and filters by category', async () => {
    const user = userEvent.setup();
    stubMapFetch();

    renderWithAuth(<MapPage />, { user: makeUser({ nextPortId: 1 }) });

    expect(await screen.findByRole('heading', { name: 'Rotterdam' })).toBeInTheDocument();
    expect(await screen.findByText('Near Cafe')).toBeInTheDocument();
    expect(screen.getByText('Harbour Bar')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Bars' }));

    expect(screen.getByRole('button', { name: 'Bars' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Harbour Bar')).toBeInTheDocument();
    expect(screen.queryByText('Near Cafe')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View place' })).toHaveAttribute('href', '/places/14');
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

    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('heading', { name: 'Near Cafe' })).not.toBeInTheDocument();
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
    expect(screen.getByText(/Last position/)).toBeInTheDocument();
    expect(fitBounds).toHaveBeenCalledWith(
      [
        [51.92, 4.48],
        [51.95, 4.5],
      ],
      { padding: [48, 48], maxZoom: 13 },
    );

    await user.click(screen.getByRole('button', { name: 'Show ship' }));

    expect(setView).toHaveBeenCalledWith([51.95, 4.5], 10);
  });

  it('explains when the ship has no AIS position yet and can refresh', async () => {
    const user = userEvent.setup();
    const fetchMock = stubMapFetch(null);

    renderWithAuth(<MapPage />, {
      user: makeUser({ nextPortId: 1, vesselMmsi: '244070504' }),
    });

    await screen.findByRole('heading', { name: 'Rotterdam' });

    expect(
      await screen.findByText(/No AIS position yet for MMSI 244070504/),
    ).toBeInTheDocument();

    const shipRequests = () =>
      fetchMock.mock.calls.filter(([input]) => String(input) === '/api/me/ship').length;
    const before = shipRequests();

    await user.click(screen.getByRole('button', { name: 'Refresh ship' }));

    await waitFor(() => expect(shipRequests()).toBe(before + 1));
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
