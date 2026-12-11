import { parseEta } from './parseEta';

const now = new Date('2026-06-15T12:00:00.000Z');

describe('parseEta', () => {
  it('builds a UTC date from the current year', () => {
    expect(parseEta({ Month: 7, Day: 4, Hour: 18, Minute: 30 }, now)).toEqual(
      new Date('2026-07-04T18:30:00.000Z'),
    );
  });

  it('treats the AIS "not available" markers as null', () => {
    expect(parseEta({ Month: 0, Day: 4, Hour: 18, Minute: 30 }, now)).toBeNull();
    expect(parseEta({ Month: 7, Day: 0, Hour: 18, Minute: 30 }, now)).toBeNull();
    expect(parseEta({ Month: 7, Day: 4, Hour: 24, Minute: 30 }, now)).toBeNull();
    expect(parseEta({ Month: 7, Day: 4, Hour: 18, Minute: 60 }, now)).toBeNull();
    expect(parseEta(null, now)).toBeNull();
  });

  it('rolls over to next year for a December to January crossing', () => {
    const december = new Date('2026-12-20T00:00:00.000Z');
    expect(parseEta({ Month: 1, Day: 5, Hour: 9, Minute: 0 }, december)).toEqual(
      new Date('2027-01-05T09:00:00.000Z'),
    );
  });
});
