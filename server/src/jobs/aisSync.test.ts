import type { AliasMap } from '../ais/matchDestination';
import {
  fetchOpenWatersVessels,
  parseOpenWatersResponse,
} from '../ais/openWaters';
import { runAisSync } from './aisSync';
import type { ShipPosition, VesselReport } from './aisSync';

const aliases: AliasMap = new Map([
  ['NLRTM', 1],
  ['DEHAM', 2],
]);
const now = new Date('2026-12-11T18:00:00.000Z');

function feature(overrides: {
  geometry?: unknown;
  properties?: Record<string, unknown>;
} = {}) {
  return {
    type: 'Feature',
    id: 244070504,
    geometry:
      'geometry' in overrides
        ? overrides.geometry
        : {
            type: 'Point',
            coordinates: [4.347956666666667, 51.89563666666666],
          },
    properties: {
      mmsi: 244070504,
      name: 'TRANQUILO',
      destination: 'NLRTM',
      eta: '05-08 06:36',
      sog: 7.8,
      cog: 65.5,
      seen: '2026-12-11T18:01:12.000Z',
      ...overrides.properties,
    },
  };
}

function featureCollection(features: unknown[]) {
  return { type: 'FeatureCollection', features };
}

describe('parseOpenWatersResponse', () => {
  it('reads the position, static data and ETA from a vessel', () => {
    const { reports, positions } = parseOpenWatersResponse(
      featureCollection([feature()]),
      aliases,
      now,
    );

    expect(reports).toEqual([
      {
        mmsi: '244070504',
        name: 'TRANQUILO',
        destination: 'NLRTM',
        matchedPortId: 1,
        eta: new Date('2027-05-08T06:36:00.000Z'),
        seenAt: new Date('2026-12-11T18:01:12.000Z'),
      },
    ]);
    expect(positions).toEqual([
      {
        mmsi: '244070504',
        lat: 51.89563666666666,
        lng: 4.347956666666667,
        sog: 7.8,
        cog: 65.5,
        heading: null,
        seenAt: new Date('2026-12-11T18:01:12.000Z'),
      },
    ]);
  });

  it('keeps a report when the vessel has never reported a position', () => {
    const { reports, positions } = parseOpenWatersResponse(
      featureCollection([feature({ geometry: null })]),
      aliases,
      now,
    );

    expect(reports).toHaveLength(1);
    expect(positions).toHaveLength(0);
  });

  it('skips unavailable positions but keeps the static report', () => {
    const { reports, positions } = parseOpenWatersResponse(
      featureCollection([
        feature({
          geometry: { type: 'Point', coordinates: [181, 91] },
          properties: { heading: 511 },
        }),
      ]),
      aliases,
      now,
    );

    expect(reports).toHaveLength(1);
    expect(positions).toHaveLength(0);
  });

  it('returns a null ETA when the time is not available', () => {
    const { reports } = parseOpenWatersResponse(
      featureCollection([feature({ properties: { eta: '05-08' } })]),
      aliases,
      now,
    );

    expect(reports[0].eta).toBeNull();
  });

  it('skips features without a valid MMSI or observation time', () => {
    const { reports, positions } = parseOpenWatersResponse(
      featureCollection([
        feature({ properties: { mmsi: 123 } }),
        feature({ properties: { seen: 'not-a-date' } }),
        null,
      ]),
      aliases,
      now,
    );

    expect(reports).toHaveLength(0);
    expect(positions).toHaveLength(0);
  });
});

describe('fetchOpenWatersVessels', () => {
  it('batches MMSIs ten at a time and sends a descriptive user agent', async () => {
    const fetchFn = jest.fn(
      async () => new Response(JSON.stringify(featureCollection([])), { status: 200 }),
    ) as unknown as typeof fetch;
    const mmsis = Array.from({ length: 11 }, (_, index) => String(100000000 + index));

    const payloads = await fetchOpenWatersVessels(mmsis, {
      fetchFn,
      url: 'https://example.test/v1/vessels',
      userAgent: 'Test/1.0 (test@example.com)',
    });

    expect(payloads).toHaveLength(2);
    const calls = (fetchFn as unknown as jest.Mock).mock.calls;
    expect(calls[0][0]).toBe(
      `https://example.test/v1/vessels?mmsi=${mmsis.slice(0, 10).join(',')}`,
    );
    expect(calls[1][0]).toBe(`https://example.test/v1/vessels?mmsi=${mmsis[10]}`);
    expect(calls[0][1]).toMatchObject({
      headers: { 'User-Agent': 'Test/1.0 (test@example.com)' },
    });
  });
});

describe('runAisSync', () => {
  it('forwards static and position data for tracked vessels', async () => {
    const fetchFn = jest.fn(
      async () => new Response(JSON.stringify(featureCollection([feature()])), { status: 200 }),
    ) as unknown as typeof fetch;
    const reports: VesselReport[] = [];
    const positions: ShipPosition[] = [];

    const result = await runAisSync({
      mmsis: ['244070504', '244070505'],
      aliases,
      fetchFn,
      now,
      onReport: (report) => {
        reports.push(report);
      },
      onPosition: (position) => {
        positions.push(position);
      },
    });

    expect(result).toEqual({ received: 2, reported: 1, positioned: 1 });
    expect(reports).toHaveLength(1);
    expect(reports[0].mmsi).toBe('244070504');
    expect(positions).toHaveLength(1);
    expect(positions[0]).toMatchObject({ mmsi: '244070504', lat: 51.89563666666666 });
  });
});
