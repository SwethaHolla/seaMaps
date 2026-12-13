import type { Place } from '../api/types';

export interface PlaceCategoryGroup {
  category: string;
  label: string;
  places: Place[];
}

const CATEGORY_LABELS: Record<string, string> = {
  cafe: 'Cafes',
  restaurant: 'Restaurants',
  bar: 'Bars',
  attraction: 'Things to do',
  supermarket: 'Supermarkets',
};

const CATEGORY_ORDER = ['cafe', 'restaurant', 'bar', 'attraction', 'supermarket'];

export function categoryLabel(category: string): string {
  if (CATEGORY_LABELS[category]) {
    return CATEGORY_LABELS[category];
  }
  return category.charAt(0).toUpperCase() + category.slice(1);
}

// Opens Google Maps at the place's coordinates so the crew can read reviews and directions.
export function googleMapsUrl(place: { lat: number; lng: number }): string {
  return `https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}`;
}

export function groupPlacesByCategory(places: Place[]): PlaceCategoryGroup[] {
  const groups = new Map<string, Place[]>();
  for (const place of places) {
    const existing = groups.get(place.category);
    if (existing) {
      existing.push(place);
    } else {
      groups.set(place.category, [place]);
    }
  }

  const ordered = [...groups.keys()].sort((a, b) => {
    const aIndex = CATEGORY_ORDER.indexOf(a);
    const bIndex = CATEGORY_ORDER.indexOf(b);
    return (aIndex === -1 ? CATEGORY_ORDER.length : aIndex) - (bIndex === -1 ? CATEGORY_ORDER.length : bIndex);
  });

  return ordered.map((category) => ({
    category,
    label: categoryLabel(category),
    places: groups.get(category) ?? [],
  }));
}
