import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from 'react-leaflet';
import { getMyShip, getPlaces, getPorts } from '../api/resources';
import type { Place } from '../api/types';
import { useAuth } from '../auth/context';
import { ErrorNotice } from '../components/ErrorNotice';
import { Skeleton } from '../components/Skeleton';
import { useAsyncData } from '../hooks/useAsyncData';
import {
  arrowMarkerIcon,
  categoryMarkerIcon,
  portMarkerIcon,
  shipMarkerIcon,
  TILE_ATTRIBUTION,
  TILE_URL,
  userMarkerIcon,
} from '../lib/map';
import { categoryLabel } from '../lib/places';

const EMPTY_PLACES: Place[] = [];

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

function bearingDegrees(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLng = toRad(bLng - aLng);
  const lat1 = toRad(aLat);
  const lat2 = toRad(bLat);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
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

function NoPort() {
  return (
    <section className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/30 p-6 text-center">
      <h1 className="text-lg font-semibold text-slate-100">Map</h1>
      <p className="mt-2 text-sm text-slate-400">
        Set your next port to see it and the nearby places on the map.
      </p>
      <Link
        to="/"
        className="mt-4 inline-block text-sm font-medium text-cyan-300 hover:text-cyan-200"
      >
        Choose your next port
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
  const { user } = useAuth();
  const nextPortId = user?.nextPortId ?? null;

  const ports = useAsyncData(() => getPorts(), []);
  const places = useAsyncData(
    () => (nextPortId === null ? Promise.resolve(EMPTY_PLACES) : getPlaces(nextPortId, 200)),
    [nextPortId],
  );
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [shipReload, setShipReload] = useState(0);
  const ship = useAsyncData(
    () => (user?.vesselMmsi ? getMyShip() : Promise.resolve(null)),
    [user?.vesselMmsi, shipReload],
  );
  const [focusView, setFocusView] = useState<{
    center: [number, number];
    zoom: number;
  } | null>(null);
  const [userPosition, setUserPosition] = useState<[number, number] | null>(null);
  const [locateMessage, setLocateMessage] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [selectedPlaceId, setSelectedPlaceId] = useState<number | null>(null);

  const port =
    ports.status === 'success' && nextPortId !== null
      ? ports.data.find((item) => item.id === nextPortId)
      : undefined;

  const allPlaces = places.status === 'success' ? places.data : EMPTY_PLACES;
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

  const visiblePlaces =
    activeCategory === null
      ? allPlaces
      : allPlaces.filter((place) => place.category === activeCategory);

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

  if (nextPortId === null) {
    return <NoPort />;
  }

  if (ports.status === 'loading' || places.status === 'loading') {
    return <Skeleton className="h-[60vh] w-full rounded-2xl" />;
  }

  if (ports.status === 'error') {
    return <ErrorNotice message={ports.message} />;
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
  const shipBearing = shipData
    ? bearingDegrees(port.lat, port.lng, shipData.lat, shipData.lng)
    : null;
  const arrowPosition: [number, number] | null = shipData
    ? [
        port.lat + (shipData.lat - port.lat) * 0.78,
        port.lng + (shipData.lng - port.lng) * 0.78,
      ]
    : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">{port.name}</h1>
          <p className="text-sm text-slate-400">{port.country} · places within 3 km</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {shipData && (
            <button
              type="button"
              onClick={handleShowShip}
              className="rounded-lg border border-emerald-500/60 px-3 py-2 text-sm font-medium text-emerald-300 transition hover:border-emerald-400 disabled:opacity-60"
            >
              Show ship
            </button>
          )}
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

      {user?.vesselMmsi && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/40 px-3 py-2">
          <p className="text-sm text-slate-400">
            {shipData ? (
              <>
                <span className="font-medium text-emerald-300">
                  {shipData.name ?? 'Your ship'}
                </span>{' '}
                (MMSI {shipData.mmsi}) was{' '}
                {shipDistance !== null ? `${shipDistance.toFixed(1)} km` : 'some distance'} from{' '}
                {port.name} at {new Date(shipData.updatedAt).toLocaleString()}.
              </>
            ) : ship.status === 'loading' ? (
              `Checking the AIS position for MMSI ${user.vesselMmsi}…`
            ) : ship.status === 'error' ? (
              'Could not load the ship position.'
            ) : (
              <>
                No AIS position yet for MMSI {user.vesselMmsi}. The AIS job refreshes about every
                30 minutes.
              </>
            )}
          </p>
          {!shipData && (
            <button
              type="button"
              onClick={() => setShipReload((value) => value + 1)}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm font-medium text-slate-200 transition hover:border-slate-500"
            >
              Refresh ship
            </button>
          )}
        </div>
      )}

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

          {shipData && arrowPosition !== null && shipBearing !== null && (
            <>
              <Polyline
                positions={[center, [shipData.lat, shipData.lng]]}
                pathOptions={{
                  color: '#34d399',
                  weight: 2,
                  opacity: 0.7,
                  dashArray: '6 8',
                }}
              />
              <Marker
                position={arrowPosition}
                icon={arrowMarkerIcon(shipBearing)}
                alt="Ship direction"
              />
            </>
          )}

        <Marker position={center} icon={portMarkerIcon()}>
          <Popup>
            <p className="font-medium">{port.name}</p>
            <p className="text-xs text-slate-500">Next port</p>
          </Popup>
        </Marker>

        {shipData && (
          <Marker position={[shipData.lat, shipData.lng]} icon={shipMarkerIcon(shipData.heading)}>
            <Popup>
              <p className="font-medium">{shipData.name ?? 'Your ship'}</p>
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

          <Link
            to={`/places/${selectedPlace.id}`}
            className="mt-3 inline-block text-sm font-medium text-cyan-300 hover:text-cyan-200"
          >
            View place
          </Link>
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
