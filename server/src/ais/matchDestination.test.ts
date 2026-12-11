import { matchDestination, normalizeDestination } from './matchDestination';
import type { AliasMap } from './matchDestination';

const aliases: AliasMap = new Map([
  ['NLRTM', 1],
  ['DEHAM', 2],
  ['JEBEL ALI', 6],
  ['USLAX', 7],
  ['INNSA', 9],
]);

describe('normalizeDestination', () => {
  it('uppercases, trims and strips punctuation', () => {
    expect(normalizeDestination('  nlrtm.  ')).toBe('NLRTM');
    expect(normalizeDestination('Jebel Ali')).toBe('JEBEL ALI');
    expect(normalizeDestination('NLRTM-DEHAM')).toBe('NLRTM DEHAM');
  });
});

describe('matchDestination', () => {
  it('matches a UN/LOCODE', () => {
    expect(matchDestination('NLRTM', aliases)).toBe(1);
  });

  it('matches a port name regardless of case and punctuation', () => {
    expect(matchDestination('jebel ali', aliases)).toBe(6);
    expect(matchDestination('JEBEL ALI.', aliases)).toBe(6);
  });

  it('uses the first leg of a multi-leg destination', () => {
    expect(matchDestination('NLRTM-DEHAM', aliases)).toBe(1);
    expect(matchDestination('RTM>HAM', new Map([['RTM', 1]]))).toBe(1);
  });

  it('returns null for a destination we do not know', () => {
    expect(matchDestination('FOR ORDERS', aliases)).toBeNull();
  });

  it('returns null for a blank destination', () => {
    expect(matchDestination('', aliases)).toBeNull();
    expect(matchDestination('   ', aliases)).toBeNull();
    expect(matchDestination(null, aliases)).toBeNull();
    expect(matchDestination(undefined, aliases)).toBeNull();
  });
});
