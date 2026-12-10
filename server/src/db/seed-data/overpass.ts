export interface OverpassElement {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
}

export interface OverpassResponse {
  elements: OverpassElement[];
}

export interface SeedPlace {
  osmId: string;
  name: string;
  category: string;
  lat: number;
  lng: number;
  address: string | null;
  openingHours: string | null;
}

const AMENITY_CATEGORIES: Record<string, string> = {
  cafe: 'cafe',
  restaurant: 'restaurant',
  fast_food: 'restaurant',
  bar: 'bar',
  pub: 'bar',
};

const TOURISM_CATEGORIES: Record<string, string> = {
  attraction: 'attraction',
  museum: 'attraction',
  viewpoint: 'attraction',
};

export function categorize(tags: Record<string, string>): string | null {
  if (tags.amenity && AMENITY_CATEGORIES[tags.amenity]) {
    return AMENITY_CATEGORIES[tags.amenity];
  }
  if (tags.tourism && TOURISM_CATEGORIES[tags.tourism]) {
    return TOURISM_CATEGORIES[tags.tourism];
  }
  if (tags.shop === 'supermarket') {
    return 'supermarket';
  }
  return null;
}

export function formatAddress(tags: Record<string, string>): string | null {
  if (tags['addr:full']) {
    return tags['addr:full'];
  }
  const parts = [tags['addr:street'], tags['addr:housenumber'], tags['addr:postcode'], tags['addr:city']].filter(
    (part): part is string => Boolean(part),
  );
  return parts.length > 0 ? parts.join(' ') : null;
}

export function buildOverpassQuery(lat: number, lng: number): string {
  const around = `node(around:3000,${lat},${lng})`;
  return [
    '[out:json][timeout:25];',
    '(',
    `${around}["amenity"~"^(cafe|restaurant|fast_food|bar|pub)$"];`,
    `${around}["tourism"~"^(attraction|museum|viewpoint)$"];`,
    `${around}["shop"="supermarket"];`,
    ');',
    'out body;',
  ].join('\n');
}

export function toSeedPlace(element: OverpassElement): SeedPlace | null {
  if (element.type !== 'node' || typeof element.lat !== 'number' || typeof element.lon !== 'number') {
    return null;
  }

  const tags = element.tags ?? {};
  const name = tags.name?.trim();
  if (!name) {
    return null;
  }

  const category = categorize(tags);
  if (!category) {
    return null;
  }

  return {
    osmId: String(element.id),
    name,
    category,
    lat: element.lat,
    lng: element.lon,
    address: formatAddress(tags),
    openingHours: tags.opening_hours ?? null,
  };
}

export function toSeedPlaces(elements: OverpassElement[]): SeedPlace[] {
  return elements.map(toSeedPlace).filter((place): place is SeedPlace => place !== null);
}
