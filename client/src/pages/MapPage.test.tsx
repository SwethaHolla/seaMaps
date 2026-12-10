import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Place, Port } from '../api/types';
import { makeUser, renderWithAuth } from '../test/auth';
import { jsonResponse } from '../test/http';
import { MapPage } from './MapPage';

const { setView } = vi.hoisted(() => ({ setView: vi.fn() }));

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: { children?: ReactNode }) => <div data-testid="map">{children}</div>,
  TileLayer: () => <div data-testid="tiles" />,
  Marker: ({ children }: { children?: ReactNode }) => <div data-testid="marker">{children}</div>,
  Popup: ({ children }: { children?: ReactNode }) => <div data-testid="popup">{children}</div>,
  useMap: () => ({ setView }),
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

function stubMapFetch() {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === '/api/ports') {
      return jsonResponse(200, { ports: PORTS });
    }
    if (url === '/api/places?portId=1&limit=200') {
      return jsonResponse(200, { places: PLACES });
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
});
