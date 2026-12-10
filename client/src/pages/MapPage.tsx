import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import { getPlaces, getPorts } from '../api/resources';
import type { Place } from '../api/types';
import { useAuth } from '../auth/context';
import { ErrorNotice } from '../components/ErrorNotice';
import { Skeleton } from '../components/Skeleton';
import { useAsyncData } from '../hooks/useAsyncData';
import {
  categoryMarkerIcon,
  portMarkerIcon,
  TILE_ATTRIBUTION,
  TILE_URL,
  userMarkerIcon,
} from '../lib/map';
import { categoryLabel } from '../lib/places';

const EMPTY_PLACES: Place[] = [];

function MapFocus({ center }: { center: [number, number] | null }) {
  const map = useMap();

  useEffect(() => {
    if (center) {
      map.setView(center, 14);
    }
  }, [center, map]);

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
  const [focusPosition, setFocusPosition] = useState<[number, number] | null>(null);
  const [userPosition, setUserPosition] = useState<[number, number] | null>(null);
  const [locateMessage, setLocateMessage] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  const port =
    ports.status === 'success' && nextPortId !== null
      ? ports.data.find((item) => item.id === nextPortId)
      : undefined;

  const allPlaces = places.status === 'success' ? places.data : EMPTY_PLACES;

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

  function handleLocate() {
    if (!port) {
      return;
    }

    setLocateMessage(null);

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setFocusPosition([port.lat, port.lng]);
      setLocateMessage('Location is not available — showing the port instead.');
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        const coords: [number, number] = [position.coords.latitude, position.coords.longitude];
        setUserPosition(coords);
        setFocusPosition(coords);
        setLocateMessage('Showing your location.');
      },
      () => {
        setLocating(false);
        setUserPosition(null);
        setFocusPosition([port.lat, port.lng]);
        setLocateMessage('Location permission denied — showing the port instead.');
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-100">{port.name}</h1>
          <p className="text-sm text-slate-400">{port.country} · places within 3 km</p>
        </div>
        <button
          type="button"
          onClick={handleLocate}
          disabled={locating}
          className="rounded-lg border border-slate-700 px-3 py-2 text-sm font-medium text-slate-200 transition hover:border-slate-500 disabled:opacity-60"
        >
          {locating ? 'Locating…' : 'Locate me'}
        </button>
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
        <MapFocus center={focusPosition} />

        <Marker position={center} icon={portMarkerIcon()}>
          <Popup>
            <p className="font-medium">{port.name}</p>
            <p className="text-xs text-slate-500">Next port</p>
          </Popup>
        </Marker>

        {userPosition && <Marker position={userPosition} icon={userMarkerIcon()} />}

        {visiblePlaces.map((place) => (
          <Marker
            key={place.id}
            position={[place.lat, place.lng]}
            icon={categoryMarkerIcon(place.category)}
          >
            <Popup>
              <p className="font-medium">{place.name}</p>
              <p className="text-xs text-slate-500">
                {categoryLabel(place.category)} · {place.distance_km.toFixed(1)} km from port
              </p>
              <Link to={`/places/${place.id}`}>View place</Link>
            </Popup>
          </Marker>
        ))}
      </MapContainer>

      {visiblePlaces.length === 0 && (
        <p className="text-sm text-slate-400">No places in this category.</p>
      )}
    </div>
  );
}
