import type { SeedPlace } from './overpass';

export type GooglePlaceType = 'restaurant' | 'cafe';

export interface GooglePlace {
  id?: string;
  displayName?: { text?: string };
  location?: { latitude?: number; longitude?: number };
  formattedAddress?: string;
}

export interface GooglePlacesResponse {
  places?: GooglePlace[];
}

export const GOOGLE_PLACES_API_URL = 'https://places.googleapis.com/v1/places:searchNearby';
export const GOOGLE_PLACES_RADIUS_M = 3000;
export const GOOGLE_PLACES_MAX_RESULTS = 20;
export const GOOGLE_PLACES_FIELD_MASK =
  'places.id,places.displayName,places.location,places.formattedAddress';

export function buildGooglePlacesBody(lat: number, lng: number, type: GooglePlaceType) {
  return {
    includedTypes: [type],
    maxResultCount: GOOGLE_PLACES_MAX_RESULTS,
    locationRestriction: {
      circle: {
        center: { latitude: lat, longitude: lng },
        radius: GOOGLE_PLACES_RADIUS_M,
      },
    },
  };
}

export function toGoogleSeedPlaces(
  response: GooglePlacesResponse,
  type: GooglePlaceType,
): SeedPlace[] {
  const places: SeedPlace[] = [];

  for (const place of response.places ?? []) {
    const name = place.displayName?.text?.trim();
    const lat = place.location?.latitude;
    const lng = place.location?.longitude;

    if (
      !place.id ||
      !name ||
      typeof lat !== 'number' ||
      typeof lng !== 'number' ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng)
    ) {
      continue;
    }

    places.push({
      osmId: place.id,
      name,
      category: type,
      lat,
      lng,
      address: place.formattedAddress?.trim() || null,
      openingHours: null,
    });
  }

  return places;
}

export async function fetchGooglePlaces(
  lat: number,
  lng: number,
  type: GooglePlaceType,
  apiKey: string,
  fetchFn: typeof fetch = fetch,
): Promise<SeedPlace[]> {
  const response = await fetchFn(GOOGLE_PLACES_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': GOOGLE_PLACES_FIELD_MASK,
    },
    body: JSON.stringify(buildGooglePlacesBody(lat, lng, type)),
  });

  if (!response.ok) {
    throw new Error(`Google Places responded with HTTP ${response.status}`);
  }

  return toGoogleSeedPlaces((await response.json()) as GooglePlacesResponse, type);
}
