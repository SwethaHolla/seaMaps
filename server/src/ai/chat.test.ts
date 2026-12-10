import { buildSystemInstruction, renderReply } from './chat';
import type { ChatPlace } from '../db/chat';

function makePlace(overrides: Partial<ChatPlace> = {}): ChatPlace {
  return {
    id: 5,
    name: 'Koffie Cafe',
    category: 'cafe',
    opening_hours: null,
    distance_km: 0.4,
    ...overrides,
  };
}

describe('buildSystemInstruction', () => {
  it('lists places with distance and hours and constrains the assistant', () => {
    const places = [
      makePlace(),
      makePlace({ id: 9, name: 'Harbor Bar', category: 'bar', distance_km: 1.25, opening_hours: '12:00-02:00' }),
    ];

    const instruction = buildSystemInstruction('Rotterdam', places);

    expect(instruction).toContain('You are SeaMaps');
    expect(instruction).toContain('at Rotterdam');
    expect(instruction).toContain('1. Koffie Cafe (cafe, 0.4 km away)');
    expect(instruction).toContain('2. Harbor Bar (bar, 1.3 km away, hours: 12:00-02:00)');
    expect(instruction).toContain('under 120 words');
    expect(instruction).toContain('[#n]');
    expect(instruction).toContain('Never type a place name');
  });

  it('handles an empty place list', () => {
    const instruction = buildSystemInstruction('Rotterdam', []);
    expect(instruction).toContain('No places are available right now.');
  });
});

describe('renderReply', () => {
  const places = [
    makePlace(),
    makePlace({ id: 9, name: 'Harbor Bar', category: 'bar' }),
  ];

  it('replaces references with names and collects referenced places in order', () => {
    const result = renderReply('Try [#2] first, then [#1]. [#2] again.', places);

    expect(result.reply).toBe('Try Harbor Bar first, then Koffie Cafe. Harbor Bar again.');
    expect(result.places).toEqual([
      { id: 9, name: 'Harbor Bar', category: 'bar' },
      { id: 5, name: 'Koffie Cafe', category: 'cafe' },
    ]);
  });

  it('flags references outside the list so the route can fail closed', () => {
    const result = renderReply('Maybe [#7].', places);

    expect(result.reply).not.toContain('[#');
    expect(result.places).toEqual([]);
    expect(result.unresolvedReferences).toBe(1);
  });

  it('strips malformed markers the model may emit', () => {
    const result = renderReply('Try [#] or [#abc] instead.', places);

    expect(result.reply).not.toContain('[#');
    expect(result.places).toEqual([]);
    expect(result.unresolvedReferences).toBe(0);
  });

  it('does not duplicate a place referenced more than once', () => {
    const result = renderReply('[#1] and [#1]', places);

    expect(result.places).toHaveLength(1);
  });
});
