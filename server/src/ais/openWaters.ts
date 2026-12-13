import { matchDestination } from './matchDestination';
import type { AliasMap } from './matchDestination';
import { parseEta } from './parseEta';

export const OPEN_WATERS_URL = 'https://ais.openwaters.io/v1/vessels';
export const DEFAULT_AIS_USER_AGENT = 'SeaMaps/1.0 (demo@seamaps.app)';

const MAX_MMSIS_PER_REQUEST = 10;
const REQUEST_TIMEOUT_MS = 25_000;
const RETRY_DELAY_MS = 2_000;
const RETRYABLE_STATUSES = new Set([429, 503]);

export interface VesselReport {
  mmsi: string;
  name: string | null;
  destination: string | null;
  matchedPortId: number | null;
  eta: Date | null;
  seenAt?: Date;
}

export interface ShipPosition {
  mmsi: string;
  lat: number;
  lng: number;
  sog: number | null;
  cog: number | null;
  heading: number | null;
  seenAt?: Date;
}

interface OpenWatersFeature {
  id?: unknown;
  geometry?: { type?: unknown; coordinates?: unknown } | null;
  properties?: Record<string, unknown> | null;
}

export interface OpenWatersFetchOptions {
  fetchFn?: typeof fetch;
  url?: string;
  userAgent?: string;
}

export interface BoundingBox {
  minLat: number;
  minLon: number;
  maxLat: number;
  maxLon: number;
}

export interface OpenWatersResult {
  reports: VesselReport[];
  positions: ShipPosition[];
}

export function parseOpenWatersResponse(
  payload: unknown,
  aliases: AliasMap,
  now: Date = new Date(),
): OpenWatersResult {
  const features = (payload as { features?: unknown } | null)?.features;
  if (!Array.isArray(features)) {
    return { reports: [], positions: [] };
  }

  const reports: VesselReport[] = [];
  const positions: ShipPosition[] = [];

  for (const feature of features) {
    if (!feature || typeof feature !== 'object') {
      continue;
    }
    const parsed = parseFeature(feature as OpenWatersFeature, aliases, now);
    if (!parsed) {
      continue;
    }
    reports.push(parsed.report);
    if (parsed.position) {
      positions.push(parsed.position);
    }
  }

  return { reports, positions };
}

function parseFeature(
  feature: OpenWatersFeature,
  aliases: AliasMap,
  now: Date,
): { report: VesselReport; position: ShipPosition | null } | null {
  const properties = feature.properties ?? {};
  const rawMmsi = properties.mmsi ?? feature.id;
  const mmsi =
    typeof rawMmsi === 'number' || typeof rawMmsi === 'string' ? String(rawMmsi) : '';
  if (!/^\d{9}$/.test(mmsi)) {
    return null;
  }

  const seenAt = parseDate(properties.seen);
  if (!seenAt) {
    return null;
  }

  const destination = stringOrNull(properties.destination);
  return {
    report: {
      mmsi,
      name: stringOrNull(properties.name),
      destination,
      matchedPortId: matchDestination(destination, aliases),
      eta: parseOpenWatersEta(properties.eta, now),
      seenAt,
    },
    position: parsePosition(feature.geometry, mmsi, properties, seenAt),
  };
}

function parsePosition(
  geometry: OpenWatersFeature['geometry'],
  mmsi: string,
  properties: Record<string, unknown>,
  seenAt: Date,
): ShipPosition | null {
  if (!geometry || geometry.type !== 'Point' || !Array.isArray(geometry.coordinates)) {
    return null;
  }

  const [lng, lat] = geometry.coordinates;
  // 91/181 are the AIS "not available" sentinels, outside the valid coordinate ranges.
  if (
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180
  ) {
    return null;
  }

  return {
    mmsi,
    lat,
    lng,
    sog: normalizeSog(properties.sog),
    cog: normalizeCog(properties.cog),
    heading: normalizeHeading(properties.heading),
    seenAt,
  };
}

function parseDate(value: unknown): Date | null {
  if (typeof value !== 'string') {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function parseOpenWatersEta(value: unknown, now: Date): Date | null {
  if (typeof value !== 'string') {
    return null;
  }
  // Open Waters sends "MM-DD HH:MM" UTC, or "MM-DD" when the time is not available.
  const match = /^(\d{1,2})-(\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?$/.exec(value.trim());
  if (!match || match[3] === undefined) {
    return null;
  }
  return parseEta(
    {
      Month: Number(match[1]),
      Day: Number(match[2]),
      Hour: Number(match[3]),
      Minute: Number(match[4]),
    },
    now,
  );
}

function stringOrNull(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeSog(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value >= 102.3) {
    return null;
  }
  return value;
}

function normalizeCog(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value >= 360) {
    return null;
  }
  return value;
}

function normalizeHeading(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value >= 360) {
    return null;
  }
  return value;
}

export async function fetchOpenWatersVessels(
  mmsis: string[],
  options: OpenWatersFetchOptions = {},
): Promise<unknown[]> {
  const fetchFn = options.fetchFn ?? fetch;
  const url = options.url ?? OPEN_WATERS_URL;
  const userAgent = options.userAgent ?? DEFAULT_AIS_USER_AGENT;
  const payloads: unknown[] = [];

  for (let index = 0; index < mmsis.length; index += MAX_MMSIS_PER_REQUEST) {
    const batch = mmsis.slice(index, index + MAX_MMSIS_PER_REQUEST);
    payloads.push(await requestJson(fetchFn, `${url}?mmsi=${batch.join(',')}`, userAgent));
  }

  return payloads;
}

export function boundingBoxAround(lat: number, lng: number, radiusKm: number): BoundingBox {
  const latDelta = radiusKm / 110.574;
  const cosLat = Math.max(0.01, Math.cos((lat * Math.PI) / 180));
  const lngDelta = radiusKm / (111.32 * cosLat);

  return {
    minLat: clamp(lat - latDelta, -90, 90),
    minLon: clamp(lng - lngDelta, -180, 180),
    maxLat: clamp(lat + latDelta, -90, 90),
    maxLon: clamp(lng + lngDelta, -180, 180),
  };
}

export async function fetchOpenWatersArea(
  bbox: BoundingBox,
  options: OpenWatersFetchOptions = {},
): Promise<unknown> {
  const fetchFn = options.fetchFn ?? fetch;
  const url = options.url ?? OPEN_WATERS_URL;
  const userAgent = options.userAgent ?? DEFAULT_AIS_USER_AGENT;
  const query = [
    `bbox=${bbox.minLat},${bbox.minLon},${bbox.maxLat},${bbox.maxLon}`,
    'kind=vessel',
  ].join('&');

  return requestJson(fetchFn, `${url}?${query}`, userAgent);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

async function requestJson(
  fetchFn: typeof fetch,
  url: string,
  userAgent: string,
): Promise<unknown> {
  let attempt = 0;

  for (;;) {
    const response = await fetchFn(url, {
      headers: {
        'User-Agent': userAgent,
        Accept: 'application/geo+json, application/json',
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (response.ok) {
      return (await response.json()) as unknown;
    }

    if (RETRYABLE_STATUSES.has(response.status) && attempt === 0) {
      attempt += 1;
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
      continue;
    }

    throw new Error(`Open Waters AIS request failed with status ${response.status}`);
  }
}
