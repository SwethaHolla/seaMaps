import { describe, expect, it } from 'vitest';
import { formatSeenBy } from './read-receipts';

describe('formatSeenBy', () => {
  it('is empty when nobody has seen the message', () => {
    expect(formatSeenBy([], 3)).toBe('');
    expect(formatSeenBy([], 0)).toBe('');
  });

  it('names a single reader', () => {
    expect(formatSeenBy(['Priya'], 3)).toBe('Seen by Priya');
  });

  it('names two readers', () => {
    expect(formatSeenBy(['Priya', 'Alex'], 5)).toBe('Seen by Priya and Alex');
  });

  it('collapses larger groups into others', () => {
    expect(formatSeenBy(['Priya', 'Alex', 'Sam', 'Jo', 'Kim'], 8)).toBe(
      'Seen by Priya, Alex and 3 others',
    );
  });

  it('celebrates when everyone has seen it', () => {
    expect(formatSeenBy(['Priya', 'Alex', 'Sam'], 3)).toBe('Seen by everyone');
  });
});
