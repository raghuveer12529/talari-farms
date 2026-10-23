import { describe, it, expect } from 'vitest';
import { categoryLabel, sourceLabel } from '@/lib/ledger-labels';

describe('categoryLabel', () => {
  it('maps known codes', () => {
    expect(categoryLabel('FERTILIZER_PESTICIDES')).toBe('Fertilizer & pesticides');
    expect(categoryLabel('FARMER_PAYMENT')).toBe('Paid to farmers');
    expect(categoryLabel('FRUIT_SALES')).toBe('Fruit');
    expect(categoryLabel('EQUIPMENT')).toBe('Equipment');
  });

  it('sentence-cases legacy and unknown codes', () => {
    expect(categoryLabel('LABOR')).toBe('Labor');
    expect(categoryLabel('SOME_NEW_THING')).toBe('Some new thing');
  });
});

describe('sourceLabel', () => {
  it('names the partner who paid', () => {
    expect(sourceLabel('OWN_POCKET', 'Siva')).toBe('Paid by Siva');
    expect(sourceLabel('OWN_POCKET')).toBe('Paid by partner');
  });

  it('labels farm money and legacy loan funds', () => {
    expect(sourceLabel('FARM_INCOME')).toBe('Farm money');
    expect(sourceLabel('LOAN_FUNDS')).toBe('Loan funds');
  });
});
