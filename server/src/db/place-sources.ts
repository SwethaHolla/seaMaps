import { fetchGooglePlaces } from './seed-data/google-places';
import { fetchLatLngPlaces } from './seed-data/latlng';
import { buildOverpassQuery, toSeedPlaces } from './seed-data/overpass';
import type { OverpassResponse, SeedPlace } from './seed-data/overpass';
import { PORTS } from './seed-data/ports';

const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
const OVERPASS_USER_AGENT = 'SeaMaps place refresh (contact: admin@seamaps.app)';
const OVERPASS_TIMEOUT_MS = 60_000;
const RETRY_DELAY_MS = 5_000;
const SAME_POINT_KM = 1;

export interface SearchPoint {
  lat: number;
  lng: number;
}

export interface PlaceSourceKeys {
  latLngKey: string;
  googlePlacesKey?: string | null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function distanceKm(a: SearchPoint, b: SearchPoint): number {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * earthRadiusKm * Math.asin(Math.min(1, Math.sqrt(h)));
}

// A port is searched around both its berth and the nearby city centre, unless they are the same place.
export function searchPointsForPort(port: {
  name: string;
  lat: number;
  lng: number;
}): SearchPoint[] {
  const points: SearchPoint[] = [{ lat: port.lat, lng: port.lng }];
  const seed = PORTS.find((item) => item.name === port.name);
  if (!seed) {
    return points;
  }

  const city: SearchPoint = { lat: seed.cityLat, lng: seed.cityLng };
  if (points.every((point) => distanceKm(point, city) > SAME_POINT_KM)) {
    points.push(city);
  }
  return points;
}

function logSourceError(source: string, err: unknown): void {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`  Failed to fetch ${source} places: ${message}`);
}

export async function fetchOverpassPlaces(
  lat: number,
  lng: number,
  fetchFn: typeof fetch = fetch,
): Promise<SeedPlace[]> {
  const overpassQuery = buildOverpassQuery(lat, lng);

  const request = async (): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), OVERPASS_TIMEOUT_MS);
    try {
      return await fetchFn(OVERPASS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': OVERPASS_USER_AGENT,
        },
        body: `data=${encodeURIComponent(overpassQuery)}`,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  };

  let response = await request();
  if (response.status === 429 || response.status === 504) {
    await sleep(RETRY_DELAY_MS);
    response = await request();
  }

  if (!response.ok) {
    throw new Error(`Overpass responded with HTTP ${response.status}`);
  }

  return toSeedPlaces(((await response.json()) as OverpassResponse).elements);
}

export async function fetchCafesAndRestaurants(
  points: SearchPoint[],
  keys: PlaceSourceKeys,
  fetchFn: typeof fetch = fetch,
): Promise<SeedPlace[]> {
  const found = new Map<string, SeedPlace>();

  for (const point of points) {
    try {
      const cafes = await fetchLatLngPlaces(point.lat, point.lng, 'cafe', keys.latLngKey, fetchFn);
      for (const place of cafes) {
        found.set(place.osmId, place);
      }
    } catch (err) {
      logSourceError('LatLng cafe', err);
    }

    let restaurants: SeedPlace[] = [];
    if (keys.googlePlacesKey) {
      try {
        restaurants = await fetchGooglePlaces(
          point.lat,
          point.lng,
          'restaurant',
          keys.googlePlacesKey,
          fetchFn,
        );
      } catch (err) {
        logSourceError('Google restaurant', err);
      }
    }

    if (restaurants.length === 0) {
      try {
        restaurants = await fetchLatLngPlaces(
          point.lat,
          point.lng,
          'restaurant',
          keys.latLngKey,
          fetchFn,
        );
      } catch (err) {
        logSourceError('LatLng restaurant', err);
      }
    }

    for (const place of restaurants) {
      found.set(place.osmId, place);
    }
  }

  return [...found.values()];
}

export function mergePlaces(lists: SeedPlace[][]): SeedPlace[] {
  const found = new Map<string, SeedPlace>();
  for (const list of lists) {
    for (const place of list) {
      found.set(place.osmId, place);
    }
  }
  return [...found.values()];
}
