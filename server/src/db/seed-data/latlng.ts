import type { SeedPlace } from './overpass';

export type LatLngCategory = 'restaurant' | 'cafe';

export interface LatLngPlace {
  id: string;
  name: string;
  category: string;
  lat: number;
  lon: number;
  country?: string;
  region?: string;
  locality?: string;
  distance_m?: number;
}

export interface LatLngResponse {
  places: LatLngPlace[];
}

export const LATLNG_API_URL = 'https://api.latlng.work/v1/places/nearby';
export const LATLNG_RADIUS_M = 3000;
export const LATLNG_LIMIT = 100;

export function buildLatLngUrl(lat: number, lon: number, category: LatLngCategory): string {
  const params = new URLSearchParams({
    lat: String(lat),
    lon: String(lon),
    radius: String(LATLNG_RADIUS_M),
    category,
    limit: String(LATLNG_LIMIT),
  });
  return `${LATLNG_API_URL}?${params.toString()}`;
}

export function toSeedPlaces(response: LatLngResponse): SeedPlace[] {
  const places: SeedPlace[] = [];

  for (const place of response.places ?? []) {
    if (place.category !== 'restaurant' && place.category !== 'cafe') {
      continue;
    }

    const name = place.name?.trim();
    if (
      place.id === undefined ||
      !name ||
      !Number.isFinite(place.lat) ||
      !Number.isFinite(place.lon)
    ) {
      continue;
    }

    places.push({
      osmId: String(place.id),
      name,
      category: place.category,
      lat: place.lat,
      lng: place.lon,
      address: null,
      openingHours: null,
    });
  }

  return places;
}

export async function fetchLatLngPlaces(
  lat: number,
  lon: number,
  category: LatLngCategory,
  apiKey: string,
  fetchFn: typeof fetch = fetch,
): Promise<SeedPlace[]> {
  const response = await fetchFn(buildLatLngUrl(lat, lon, category), {
    headers: { 'X-Api-Key': apiKey },
  });

  if (!response.ok) {
    throw new Error(`LatLng responded with HTTP ${response.status}`);
  }

  return toSeedPlaces((await response.json()) as LatLngResponse);
}
