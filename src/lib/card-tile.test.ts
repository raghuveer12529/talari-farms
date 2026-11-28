import { describe, it, expect } from 'vitest';
import { dateTileParts, initialsOf } from '@/lib/card-tile';

describe('dateTileParts', () => {
  it('splits a stored (UTC midnight) date into a two-digit day and short month', () => {
    expect(dateTileParts(new Date(Date.UTC(2026, 9, 3)))).toEqual({ day: '03', month: 'OCT' });
    expect(dateTileParts(new Date(Date.UTC(2026, 8, 20)))).toEqual({ day: '20', month: 'SEP' });
  });
});

describe('initialsOf', () => {
  it('takes the first letters of the first two words', () => {
    expect(initialsOf('Sri Balaji Traders')).toBe('SB');
    expect(initialsOf('ramesh')).toBe('R');
  });
  it('skips dashes and symbols between words', () => {
    expect(initialsOf('TEST – Mart HYD')).toBe('TM');
  });
  it('falls back to a dot for an empty name', () => {
    expect(initialsOf('  ')).toBe('·');
  });
});
