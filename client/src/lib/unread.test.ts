import { describe, expect, it } from 'vitest';
import { formatUnreadBadge } from './unread';

describe('formatUnreadBadge', () => {
  it('hides zero and negative counts', () => {
    expect(formatUnreadBadge(0)).toBe('');
    expect(formatUnreadBadge(-3)).toBe('');
  });

  it('shows counts from 1 to 99', () => {
    expect(formatUnreadBadge(1)).toBe('1');
    expect(formatUnreadBadge(42)).toBe('42');
    expect(formatUnreadBadge(99)).toBe('99');
  });

  it('caps larger counts at 99+', () => {
    expect(formatUnreadBadge(100)).toBe('99+');
    expect(formatUnreadBadge(1234)).toBe('99+');
  });
});
