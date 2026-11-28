import { describe, it, expect } from 'vitest';
import { periodRange, buildHomeSummary } from './home-summary';

const NOW = new Date('2026-10-23T10:00:00Z');
const d = (s: string) => new Date(`${s}T00:00:00Z`);
const empty = { deliveries: [], purchases: [], expenses: [], otherIncome: [], farmMoneyInHand: 500 };

describe('periodRange', () => {
  it('THIS_MONTH is the UTC calendar month, to exclusive', () => {
    expect(periodRange('THIS_MONTH', NOW)).toEqual({ from: d('2026-10-01'), to: d('2026-11-01') });
  });
  it('LAST_MONTH', () => {
    expect(periodRange('LAST_MONTH', NOW)).toEqual({ from: d('2026-09-01'), to: d('2026-10-01') });
  });
  it('ALL is unbounded', () => {
    expect(periodRange('ALL', NOW)).toEqual({ from: null, to: null });
  });
  it('uses the Asia/Kolkata month: 1 Nov 01:30 IST is already November', () => {
    expect(periodRange('THIS_MONTH', new Date('2026-10-31T20:00:00Z'))).toEqual({
      from: d('2026-11-01'),
      to: d('2026-12-01'),
    });
  });
  it('LAST_MONTH wraps over the year end', () => {
    expect(periodRange('LAST_MONTH', new Date('2026-01-15T10:00:00Z'))).toEqual({
      from: d('2025-12-01'),
      to: d('2026-01-01'),
    });
  });
});

describe('buildHomeSummary', () => {
  it('counts an expense dated 1 Oct this month, not 30 Sep', () => {
    const s = buildHomeSummary(
      {
        ...empty,
        expenses: [
          { amount: 100, category: 'FUEL', date: d('2026-10-01'), partnerId: 'a' },
          { amount: 70, category: 'FUEL', date: d('2026-09-30'), partnerId: 'a' },
        ],
      },
      'THIS_MONTH',
      NOW,
    );
    expect(s.expenses).toEqual([{ category: 'FUEL', amount: 100 }]);
  });

  it('delivered worth, received and pending', () => {
    const s = buildHomeSummary(
      {
        ...empty,
        deliveries: [
          { amount: 17500, paid: 0, date: d('2026-10-05'), recordedById: 'a' },
          { amount: 12000, paid: 12000, date: d('2026-10-06'), recordedById: 'a' },
          { amount: 999, paid: 0, date: d('2026-08-06'), recordedById: 'a' },
        ],
        otherIncome: [
          { amount: 40, date: d('2026-10-02') },
          { amount: 60, date: d('2026-07-02') },
        ],
      },
      'THIS_MONTH',
      NOW,
    );
    expect(s.moneyIn).toEqual({ deliveredWorth: 29500, received: 12000, pending: 17500, otherIncome: 40 });
  });

  it('purchases paid and to pay', () => {
    const s = buildHomeSummary(
      { ...empty, purchases: [{ amount: 1000, paid: 400, date: d('2026-10-05'), recordedById: 'a' }] },
      'ALL',
      NOW,
    );
    expect(s.moneyOut).toEqual({ boughtWorth: 1000, paid: 400, toPay: 600 });
  });

  it('collapses five categories into top three plus EVERYTHING_ELSE', () => {
    const cats = [['A', 50], ['B', 40], ['C', 30], ['D', 20], ['E', 10]] as const;
    const s = buildHomeSummary(
      { ...empty, expenses: cats.map(([category, amount]) => ({ category, amount, date: d('2026-10-03'), partnerId: 'a' })) },
      'ALL',
      NOW,
    );
    expect(s.expenses).toEqual([
      { category: 'A', amount: 50 },
      { category: 'B', amount: 40 },
      { category: 'C', amount: 30 },
      { category: 'EVERYTHING_ELSE', amount: 30 },
    ]);
  });

  it('partner view keeps only their rows; farm money unchanged', () => {
    const s = buildHomeSummary(
      {
        ...empty,
        deliveries: [
          { amount: 100, paid: 0, date: d('2026-10-05'), recordedById: 'a' },
          { amount: 200, paid: 0, date: d('2026-10-05'), recordedById: 'b' },
        ],
        purchases: [{ amount: 300, paid: 0, date: d('2026-10-05'), recordedById: 'b' }],
        expenses: [
          { amount: 5, category: 'FUEL', date: d('2026-10-05'), partnerId: 'a' },
          { amount: 7, category: 'FUEL', date: d('2026-10-05'), partnerId: 'b' },
        ],
      },
      'ALL',
      NOW,
      'a',
    );
    expect(s.moneyIn.deliveredWorth).toBe(100);
    expect(s.moneyOut.boughtWorth).toBe(0);
    expect(s.expenses).toEqual([{ category: 'FUEL', amount: 5 }]);
    expect(s.farmMoneyInHand).toBe(500);
  });
});
