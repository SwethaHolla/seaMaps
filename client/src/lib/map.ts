import L from 'leaflet';

export const TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
export const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export const CATEGORY_COLORS: Record<string, string> = {
  cafe: '#22d3ee',
  restaurant: '#f59e0b',
  bar: '#a855f7',
  attraction: '#34d399',
  supermarket: '#f472b6',
};

const FALLBACK_COLOR = '#94a3b8';
const iconCache = new Map<string, L.DivIcon>();

export function categoryColor(category: string): string {
  return CATEGORY_COLORS[category] ?? FALLBACK_COLOR;
}

function dotIcon(color: string, size: number): L.DivIcon {
  return L.divIcon({
    className: '',
    html: `<span style="display:block;width:${size}px;height:${size}px;border-radius:9999px;background:${color};border:2px solid #0f172a;box-shadow:0 0 0 2px ${color}66;"></span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
  });
}

export function categoryMarkerIcon(category: string): L.DivIcon {
  const color = categoryColor(category);
  const cached = iconCache.get(color);
  if (cached) {
    return cached;
  }
  const icon = dotIcon(color, 16);
  iconCache.set(color, icon);
  return icon;
}

export function portMarkerIcon(): L.DivIcon {
  return L.divIcon({
    className: '',
    html: '<span style="display:block;width:18px;height:18px;border-radius:4px;transform:rotate(45deg);background:#38bdf8;border:2px solid #0f172a;"></span>',
    iconSize: [18, 18],
    iconAnchor: [9, 9],
    popupAnchor: [0, -9],
  });
}

export function userMarkerIcon(): L.DivIcon {
  return L.divIcon({
    className: '',
    html: '<span style="display:block;width:16px;height:16px;border-radius:9999px;background:#f97316;border:2px solid #ffffff;"></span>',
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });
}

export function shipMarkerIcon(heading: number | null = null): L.DivIcon {
  const rotation = heading ?? 0;
  return L.divIcon({
    className: '',
    html: `<span style="display:block;width:0;height:0;border-left:7px solid transparent;border-right:7px solid transparent;border-bottom:18px solid #ef4444;transform:rotate(${rotation}deg);filter:drop-shadow(0 0 2px #0f172a);"></span>`,
    iconSize: [16, 18],
    iconAnchor: [8, 9],
    popupAnchor: [0, -10],
  });
}

export function vesselMarkerIcon(heading: number | null = null): L.DivIcon {
  const rotation = heading ?? 0;
  return L.divIcon({
    className: '',
    html: `<span style="display:block;width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-bottom:13px solid #22d3ee;transform:rotate(${rotation}deg);filter:drop-shadow(0 0 2px #0f172a);"></span>`,
    iconSize: [12, 13],
    iconAnchor: [6, 6.5],
    popupAnchor: [0, -8],
  });
}
