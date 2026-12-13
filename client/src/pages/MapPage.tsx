import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from 'react-leaflet';
import { ApiError } from '../api/client';
import {
  getMyShip,
  getPlaces,
  getPortVessels,
  getPorts,
  getShipByMmsi,
  refreshPlaces,
} from '../api/resources';
import type { Place, Port, ShipPosition } from '../api/types';
import { useAuth } from '../auth/context';
import { ErrorNotice } from '../components/ErrorNotice';
import { PortPicker } from '../components/PortPicker';
import { Skeleton } from '../components/Skeleton';
import { useAsyncData } from '../hooks/useAsyncData';
import {
  categoryMarkerIcon,
  portMarkerIcon,
  shipMarkerIcon,
  TILE_ATTRIBUTION,
  TILE_URL,
  userMarkerIcon,
  vesselMarkerIcon,
} from '../lib/map';
import { categoryLabel, googleMapsUrl } from '../lib/places';

const EMPTY_PLACES: Place[] = [];
const EMPTY_SHIPS: ShipPosition[] = [];

function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const lat1 = toRad(aLat);
  const lat2 = toRad(bLat);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * earthRadiusKm * Math.asin(Math.min(1, Math.sqrt(h)));
}

function MapFocus({ view }: { view: { center: [number, number]; zoom: number } | null }) {
  const map = useMap();

  useEffect(() => {
    if (view) {
      map.setView(view.center, view.zoom);
    }
  }, [view, map]);

  return null;
}

function FitPortAndShip({
  from,
  to,
}: {
  from: [number, number];
  to: [number, number] | null;
}) {
  const map = useMap();
  const fromLat = from[0];
  const fromLng = from[1];
  const toLat = to?.[0] ?? null;
  const toLng = to?.[1] ?? null;

  useEffect(() => {
    if (toLat === null || toLng === null) {
      return;
    }
    map.fitBounds(
      [
        [fromLat, fromLng],
        [toLat, toLng],
      ],
      { padding: [48, 48], maxZoom: 13 },
    );
  }, [fromLat, fromLng, toLat, toLng, map]);

  return null;
}

function FitPortAndPlaces({
  port,
  places,
}: {
  port: [number, number];
  places: { lat: number; lng: number }[];
}) {
  const map = useMap();
  const portLat = port[0];
  const portLng = port[1];

  useEffect(() => {
    if (places.length === 0) {
      return;
    }

    let minLat = portLat;
    let maxLat = portLat;
    let minLng = portLng;
    let maxLng = portLng;
    for (const place of places) {
      minLat = Math.min(minLat, place.lat);
      maxLat = Math.max(maxLat, place.lat);
      minLng = Math.min(minLng, place.lng);
      maxLng = Math.max(maxLng, place.lng);
    }

    map.fitBounds(
      [
        [minLat, minLng],
        [maxLat, maxLng],
      ],
      { padding: [48, 48], maxZoom: 13 },
    );
  }, [portLat, portLng, places, map]);

  return null;
}

function NoPort({
  ports,
  onSelect,
}: {
  ports: Port[];
  onSelect: (port: Port) => Promise<void>;
}) {
  return (
    <section className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/30 p-6">
      <h1 className="text-lg font-semibold text-slate-100">Map</h1>
      <p className="mt-2 text-sm text-slate-400">
        Type where you will dock next to load its places and nearby ships on the map.
      </p>
      <div className="mt-4 max-w-xl">
        <PortPicker
          ports={ports}
          currentPortId={null}
          onSelect={onSelect}
          submitLabel="Load port map"
        />
      </div>
      <Link
        to="/"
        className="mt-4 inline-block text-sm font-medium text-cyan-300 hover:text-cyan-200"
      >
        Back to home
      </Link>
    </section>
  );
}

function CategoryChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={[
        'rounded-full border px-3 py-1.5 text-sm font-medium transition',
        active
          ? 'border-cyan-400 bg-cyan-400/10 text-cyan-300'
          : 'border-slate-700 text-slate-300 hover:border-slate-500 hover:text-slate-100',
      ].join(' ')}
    >
      {children}
    </button>
  );
}

export function MapPage() {
  const { user, updateMe } = useAuth();
  const nextPortId = user?.nextPortId ?? null;

  const ports = useAsyncData(() => getPorts(), []);
  const [placesReload, setPlacesReload] = useState(0);
  const places = useAsyncData(
    () => (nextPortId === null ? Promise.resolve(EMPTY_PLACES) : getPlaces(nextPortId, 200)),
    [nextPortId, placesReload],
  );
  const portVessels = useAsyncData(
    () => (nextPortId === null ? Promise.resolve(EMPTY_SHIPS) : getPortVessels(nextPortId)),
    [nextPortId],
  );
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const categoryPlaces = useAsyncData(
    () =>
      nextPortId === null || activeCategory === null
        ? Promise.resolve(EMPTY_PLACES)
        : getPlaces(nextPortId, 200, activeCategory),
    [nextPortId, activeCategory, placesReload],
  );
  const [mmsiInput, setMmsiInput] = useState(user?.vesselMmsi ?? '');
  const [viewMmsi, setViewMmsi] = useState(user?.vesselMmsi ?? '');
  const [mmsiError, setMmsiError] = useState<string | null>(null);
  const [shipReload, setShipReload] = useState(0);
  const ship = useAsyncData(
    () =>
      viewMmsi === ''
        ? Promise.resolve(null)
        : viewMmsi === user?.vesselMmsi
          ? getMyShip()
          : getShipByMmsi(viewMmsi),
    [viewMmsi, user?.vesselMmsi, shipReload],
  );
  const [focusView, setFocusView] = useState<{
    center: [number, number];
    zoom: number;
  } | null>(null);
  const [userPosition, setUserPosition] = useState<[number, number] | null>(null);
  const [locateMessage, setLocateMessage] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [selectedPlaceId, setSelectedPlaceId] = useState<number | null>(null);

  const port =
    ports.status === 'success' && nextPortId !== null
      ? ports.data.find((item) => item.id === nextPortId)
      : undefined;

  const allPlaces = places.status === 'success' ? places.data : EMPTY_PLACES;
  const nearbyShips = portVessels.status === 'success' ? portVessels.data : EMPTY_SHIPS;
  const visibleNearbyShips = nearbyShips.filter((vessel) => vessel.mmsi !== viewMmsi);
  const shipData = ship.status === 'success' ? ship.data : null;
  const shipDistance =
    shipData && port ? distanceKm(shipData.lat, shipData.lng, port.lat, port.lng) : null;

  const categories = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const place of allPlaces) {
      if (!seen.has(place.category)) {
        seen.add(place.category);
        list.push(place.category);
      }
    }
    return list;
  }, [allPlaces]);

  const categoryList = categoryPlaces.status === 'success' ? categoryPlaces.data : null;

  const visiblePlaces = useMemo(() => {
    if (activeCategory === null) {
      return allPlaces;
    }
    if (categoryList !== null) {
      return categoryList;
    }
    return allPlaces.filter((place) => place.category === activeCategory);
  }, [activeCategory, allPlaces, categoryList]);

  const selectedPlace =
    visiblePlaces.find((place) => place.id === selectedPlaceId) ??
    allPlaces.find((place) => place.id === selectedPlaceId) ??
    null;

  const selectedDistanceFromYou =
    selectedPlace && userPosition
      ? distanceKm(userPosition[0], userPosition[1], selectedPlace.lat, selectedPlace.lng)
      : null;

  function handleLocate() {
    if (!port) {
      return;
    }

    setLocateMessage(null);

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setFocusView({ center: [port.lat, port.lng], zoom: 14 });
      setLocateMessage('Location is not available — showing the port instead.');
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        const coords: [number, number] = [position.coords.latitude, position.coords.longitude];
        setUserPosition(coords);
        setFocusView({ center: coords, zoom: 14 });
        setLocateMessage('Showing your location.');
      },
      () => {
        setLocating(false);
        setUserPosition(null);
        setFocusView({ center: [port.lat, port.lng], zoom: 14 });
        setLocateMessage('Location permission denied — showing the port instead.');
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  function handleShowShip() {
    if (shipData) {
      setFocusView({ center: [shipData.lat, shipData.lng], zoom: 10 });
    }
  }

  function handleMmsiSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = mmsiInput.trim();
    if (trimmed !== '' && !/^[0-9]{9}$/.test(trimmed)) {
      setMmsiError('MMSI must be 9 digits');
      return;
    }
    setMmsiError(null);
    setViewMmsi(trimmed);
  }

  function handleSelectVessel(mmsi: string) {
    setMmsiInput(mmsi);
    setMmsiError(null);
    setViewMmsi(mmsi);
  }

  async function handleRefreshPlaces() {
    if (nextPortId === null) {
      return;
    }
    setRefreshing(true);
    setRefreshError(null);
    try {
      await refreshPlaces(nextPortId);
      setPlacesReload((value) => value + 1);
    } catch (err) {
      setRefreshError(
        err instanceof ApiError ? err.message : 'Could not look for new places right now.',
      );
    } finally {
      setRefreshing(false);
    }
  }

  async function handleSelectPort(next: Port) {
    await updateMe({ nextPortId: next.id });
    setActiveCategory(null);
    setSelectedPlaceId(null);
    setLocateMessage(null);
    setUserPosition(null);
    setFocusView({ center: [next.lat, next.lng], zoom: 13 });
    setMmsiInput(user?.vesselMmsi ?? '');
    setViewMmsi(user?.vesselMmsi ?? '');
    setMmsiError(null);
    setShipReload((value) => value + 1);
  }

  if (ports.status === 'loading') {
    return <Skeleton className="h-[60vh] w-full rounded-2xl" />;
  }

  if (ports.status === 'error') {
    return <ErrorNotice message={ports.message} />;
  }

  if (nextPortId === null) {
    return <NoPort ports={ports.data} onSelect={handleSelectPort} />;
  }

  if (places.status === 'loading') {
    return <Skeleton className="h-[60vh] w-full rounded-2xl" />;
  }

  if (places.status === 'error') {
    return <ErrorNotice message={places.message} />;
  }

  if (!port) {
    return (
      <ErrorNotice message="We couldn't find your next port. Set it again from the home page." />
    );
  }

  const center: [number, number] = [port.lat, port.lng];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">{port.name}</h1>
          <p className="text-sm text-slate-400">
            {port.country} · places near the port and city
            {nearbyShips.length > 0 ? ` · ${nearbyShips.length} ships nearby` : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {shipData && (
            <button
              type="button"
              onClick={handleShowShip}
              className="rounded-lg border border-emerald-500/60 px-3 py-2 text-sm font-medium text-emerald-300 transition hover:border-emerald-400 disabled:opacity-60"
            >
              Center on ship
            </button>
          )}
          <button
            type="button"
            onClick={handleRefreshPlaces}
            disabled={refreshing}
            className="rounded-lg border border-cyan-500/60 px-3 py-2 text-sm font-medium text-cyan-300 transition hover:border-cyan-400 disabled:opacity-60"
          >
            {refreshing ? 'Looking for places…' : 'Find more places'}
          </button>
          <button
            type="button"
            onClick={handleLocate}
            disabled={locating}
            className="rounded-lg border border-slate-700 px-3 py-2 text-sm font-medium text-slate-200 transition hover:border-slate-500 disabled:opacity-60"
          >
            {locating ? 'Locating…' : 'Locate me'}
          </button>
        </div>
      </div>

      {refreshError && <ErrorNotice message={refreshError} />}

      <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-3">
        <PortPicker
          ports={ports.data}
          currentPortId={nextPortId}
          onSelect={handleSelectPort}
          submitLabel="Load this port"
        />
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-3">
        <form className="flex flex-wrap items-end gap-2" onSubmit={handleMmsiSubmit} noValidate>
          <label htmlFor="map-mmsi" className="min-w-48 flex-1">
            <span className="text-sm font-medium text-slate-200">MMSI</span>
            <input
              id="map-mmsi"
              value={mmsiInput}
              onChange={(event) => setMmsiInput(event.target.value)}
              inputMode="numeric"
              placeholder="9-digit MMSI"
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 outline-none transition focus:border-cyan-400"
              aria-invalid={mmsiError ? true : undefined}
              aria-describedby={mmsiError ? 'map-mmsi-error' : undefined}
            />
          </label>
          <button
            type="submit"
            className="rounded-lg border border-cyan-500/60 px-3 py-2 text-sm font-medium text-cyan-300 transition hover:border-cyan-400"
          >
            Show ship
          </button>
          {!shipData && viewMmsi !== '' && (
            <button
              type="button"
              onClick={() => setShipReload((value) => value + 1)}
              className="rounded-lg border border-slate-700 px-3 py-2 text-sm font-medium text-slate-200 transition hover:border-slate-500"
            >
              Refresh ship
            </button>
          )}
        </form>

        {mmsiError && (
          <p id="map-mmsi-error" role="alert" className="mt-2 text-sm text-rose-300">
            {mmsiError}
          </p>
        )}

        <p className="mt-2 text-sm text-slate-400">
          {viewMmsi === '' ? (
            'Enter an MMSI to view any ship. Nearby ships are shown on the map.'
          ) : shipData ? (
            <>
              <span className="font-medium text-emerald-300">
                {shipData.name ?? 'Selected ship'}
              </span>{' '}
              (MMSI {shipData.mmsi}) was{' '}
              {shipDistance !== null ? `${shipDistance.toFixed(1)} km` : 'some distance'} from{' '}
              {port.name} at {new Date(shipData.updatedAt).toLocaleString()}.
            </>
          ) : ship.status === 'loading' ? (
            `Checking the AIS position for MMSI ${viewMmsi}.`
          ) : ship.status === 'error' ? (
            ship.message
          ) : (
            <>
              No AIS position found for MMSI {viewMmsi}. Positions are collected for vessels near
              the 10 ports.
            </>
          )}
        </p>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by category">
        <CategoryChip active={activeCategory === null} onClick={() => setActiveCategory(null)}>
          All
        </CategoryChip>
        {categories.map((category) => (
          <CategoryChip
            key={category}
            active={activeCategory === category}
            onClick={() => setActiveCategory(category)}
          >
            {categoryLabel(category)}
          </CategoryChip>
        ))}
      </div>

      {locateMessage && (
        <p role="status" className="text-sm text-slate-400">
          {locateMessage}
        </p>
      )}

        <MapContainer center={center} zoom={13} className="h-[60vh] w-full rounded-2xl" scrollWheelZoom>
          <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} />
          <MapFocus view={focusView} />
          <FitPortAndShip
            from={center}
            to={shipData ? [shipData.lat, shipData.lng] : null}
          />
          {!shipData && <FitPortAndPlaces port={center} places={visiblePlaces} />}

          {shipData && (
            <Polyline
              positions={[center, [shipData.lat, shipData.lng]]}
              pathOptions={{
                color: '#ef4444',
                weight: 2,
                opacity: 0.7,
                dashArray: '6 8',
              }}
            />
          )}

        <Marker position={center} icon={portMarkerIcon()}>
          <Popup>
            <p className="font-medium">{port.name}</p>
            <p className="text-xs text-slate-500">Next port</p>
          </Popup>
        </Marker>

        {visibleNearbyShips.map((vessel) => (
          <Marker
            key={vessel.mmsi}
            position={[vessel.lat, vessel.lng]}
            icon={vesselMarkerIcon(vessel.heading)}
            alt={`Nearby ship ${vessel.mmsi}`}
            eventHandlers={{ click: () => handleSelectVessel(vessel.mmsi) }}
          >
            <Popup>
              <p className="font-medium">{vessel.name ?? 'Unknown vessel'}</p>
              <p className="text-xs text-slate-500">MMSI {vessel.mmsi}</p>
              {vessel.sog !== null && (
                <p className="text-xs text-slate-500">{vessel.sog.toFixed(1)} kn over ground</p>
              )}
              <p className="text-xs text-slate-500">
                Last position {new Date(vessel.updatedAt).toLocaleString()}
              </p>
              <button type="button" onClick={() => handleSelectVessel(vessel.mmsi)}>
                View this ship
              </button>
            </Popup>
          </Marker>
        ))}

        {shipData && (
          <Marker
            position={[shipData.lat, shipData.lng]}
            icon={shipMarkerIcon(shipData.heading)}
            alt={`Selected ship ${shipData.mmsi}`}
          >
            <Popup>
              <p className="font-medium">{shipData.name ?? 'Selected ship'}</p>
              <p className="text-xs text-slate-500">MMSI {shipData.mmsi}</p>
              {shipData.sog !== null && (
                <p className="text-xs text-slate-500">{shipData.sog.toFixed(1)} kn over ground</p>
              )}
              {shipData.cog !== null && (
                <p className="text-xs text-slate-500">{Math.round(shipData.cog)}° course</p>
              )}
              <p className="text-xs text-slate-500">
                Last position {new Date(shipData.updatedAt).toLocaleString()}
              </p>
            </Popup>
          </Marker>
        )}

        {userPosition && (
          <Marker position={userPosition} icon={userMarkerIcon()}>
            <Popup>
              <p className="font-medium">You are here</p>
              <p className="text-xs text-slate-500">
                {distanceKm(userPosition[0], userPosition[1], port.lat, port.lng).toFixed(1)} km
                from {port.name}
              </p>
            </Popup>
          </Marker>
        )}

        {visiblePlaces.map((place) => (
          <Marker
            key={place.id}
            position={[place.lat, place.lng]}
            icon={categoryMarkerIcon(place.category)}
            eventHandlers={{ click: () => setSelectedPlaceId(place.id) }}
          >
            <Popup>
              <p className="font-medium">{place.name}</p>
              <p className="text-xs text-slate-500">
                {categoryLabel(place.category)} - {place.distance_km.toFixed(1)} km from port
              </p>
              <button type="button" onClick={() => setSelectedPlaceId(place.id)}>
                Show details
              </button>{' '}
              <Link to={`/places/${place.id}`}>View place</Link>
            </Popup>
          </Marker>
        ))}
      </MapContainer>

      <p className="text-xs text-slate-500">
        Nearby ships come from{' '}
        <a
          href="https://openwaters.io/ais/"
          target="_blank"
          rel="noreferrer"
          className="text-cyan-300 hover:text-cyan-200"
        >
          Open Waters AIS
        </a>{' '}
        and are within about 15 km of {port.name}. Positions refresh about every 30 minutes.
      </p>

      {portVessels.status === 'error' && (
        <p className="text-xs text-rose-300">Nearby ships could not be loaded.</p>
      )}

      {selectedPlace ? (
        <section className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-100">{selectedPlace.name}</h2>
              <p className="text-sm text-slate-400">{categoryLabel(selectedPlace.category)}</p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedPlaceId(null)}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-200 transition hover:border-slate-500"
            >
              Close
            </button>
          </div>

          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-slate-500">Address</dt>
              <dd className="text-slate-200">{selectedPlace.address ?? 'Not listed'}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Opening hours</dt>
              <dd className="text-slate-200">{selectedPlace.opening_hours ?? 'Not listed'}</dd>
            </div>
            <div>
              <dt className="text-slate-500">From port</dt>
              <dd className="text-slate-200">{selectedPlace.distance_km.toFixed(1)} km</dd>
            </div>
            {selectedDistanceFromYou !== null && (
              <div>
                <dt className="text-slate-500">From you</dt>
                <dd className="text-slate-200">{selectedDistanceFromYou.toFixed(1)} km</dd>
              </div>
            )}
          </dl>

          <div className="mt-3 flex flex-wrap items-center gap-4">
            <Link
              to={`/places/${selectedPlace.id}`}
              className="text-sm font-medium text-cyan-300 hover:text-cyan-200"
            >
              View place
            </Link>
            <a
              href={googleMapsUrl(selectedPlace)}
              target="_blank"
              rel="noreferrer"
              className="text-sm font-medium text-cyan-300 hover:text-cyan-200"
            >
              View on Google Maps
            </a>
          </div>
        </section>
      ) : (
        <section className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4">
          <p className="text-sm text-slate-400">
            {userPosition
              ? `You are ${distanceKm(userPosition[0], userPosition[1], port.lat, port.lng).toFixed(1)} km from ${port.name}. Tap a place to see its details.`
              : 'Tap a restaurant or cafe to see its details. Use Locate me to see where you are and how far you are from the port.'}
          </p>
        </section>
      )}

      {visiblePlaces.length === 0 && (
        <p className="text-sm text-slate-400">No places in this category.</p>
      )}
    </div>
  );
}
