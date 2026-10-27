import { describe, it, expect } from 'vitest';
import { formatDate } from '@/lib/format';

describe('formatDate', () => {
  it('writes dates one way everywhere: "5 Sep 2026", no leading zero, no "Sept"', () => {
    expect(formatDate(new Date(Date.UTC(2026, 8, 5)))).toBe('5 Sep 2026');
    expect(formatDate(new Date(Date.UTC(2026, 9, 15)))).toBe('15 Oct 2026');
  });
  it('uses India time, so a late-evening UTC timestamp lands on the next day', () => {
    expect(formatDate('2026-10-27T19:56:23Z')).toBe('28 Oct 2026');
  });
  it('shows a dash for no date', () => {
    expect(formatDate(null)).toBe('—');
  });
});
