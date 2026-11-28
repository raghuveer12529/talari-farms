import { describe, it, expect } from 'vitest';
import { ledgerEntrySchema, ledgerEntryEditSchema, FUND_SOURCE_LABELS } from '@/lib/ledger-schemas';

const validEntry = {
  type: 'EXPENDITURE',
  amount: '1250.50',
  category: 'TRANSPORT',
  date: '2026-07-01',
  source: 'OWN_POCKET',
  notes: null,
};

describe('ledgerEntrySchema', () => {
  it('accepts a valid expenditure and coerces the amount to a number', () => {
    const parsed = ledgerEntrySchema.parse(validEntry);
    expect(parsed.amount).toBe(1250.5);
    expect(parsed.date).toEqual(new Date('2026-07-01'));
  });

  it('rejects a zero amount', () => {
    const r = ledgerEntrySchema.safeParse({ ...validEntry, amount: '0' });
    expect(r.success).toBe(false);
    expect(r.error!.issues[0].message).toMatch(/positive/i);
  });

  it('rejects a negative amount', () => {
    expect(ledgerEntrySchema.safeParse({ ...validEntry, amount: '-5' }).success).toBe(false);
  });

  it('rejects a non-numeric amount instead of storing NaN', () => {
    const r = ledgerEntrySchema.safeParse({ ...validEntry, amount: 'abc' });
    expect(r.success).toBe(false);
  });

  it('rejects an empty amount', () => {
    expect(ledgerEntrySchema.safeParse({ ...validEntry, amount: '' }).success).toBe(false);
  });

  it('rejects an amount that overflows Decimal(12,2)', () => {
    const r = ledgerEntrySchema.safeParse({ ...validEntry, amount: '10000000000' });
    expect(r.success).toBe(false);
    expect(r.error!.issues[0].message).toMatch(/too large/i);
  });

  it('rejects more than two decimal places rather than letting the database round', () => {
    const r = ledgerEntrySchema.safeParse({ ...validEntry, amount: '10.125' });
    expect(r.success).toBe(false);
    expect(r.error!.issues[0].message).toMatch(/paise|decimal/i);
  });

  it('rejects an unparseable date', () => {
    expect(ledgerEntrySchema.safeParse({ ...validEntry, date: 'not-a-date' }).success).toBe(false);
  });

  it('rejects an unknown entry type', () => {
    expect(ledgerEntrySchema.safeParse({ ...validEntry, type: 'TRANSFER' }).success).toBe(false);
  });

  it('requires a fund source on an expenditure', () => {
    const r = ledgerEntrySchema.safeParse({ ...validEntry, source: null });
    expect(r.success).toBe(false);
    expect(r.error!.issues[0].message).toBe('Choose who paid: farm money or a partner');
  });

  it('accepts an expenditure funded from farm income', () => {
    const parsed = ledgerEntrySchema.parse({ ...validEntry, source: 'FARM_INCOME' });
    expect(parsed.source).toBe('FARM_INCOME');
  });

  it('rejects LOAN_FUNDS on a new entry — loans are a liability, not a spendable pool', () => {
    const r = ledgerEntrySchema.safeParse({ ...validEntry, source: 'LOAN_FUNDS' });
    expect(r.success).toBe(false);
  });

  it('rejects manual income — it comes from client payments in Sales', () => {
    const r = ledgerEntrySchema.safeParse({ type: 'INCOME', amount: 100, category: 'FRUIT_SALES', date: '2026-10-01' });
    expect(r.success).toBe(false);
    expect(r.error!.issues.map((i) => i.message)).toContain('Income comes from client payments in Sales.');
  });

  it('requires notes when the category is OTHER', () => {
    const r = ledgerEntrySchema.safeParse({ ...validEntry, category: 'OTHER', notes: '   ' });
    expect(r.success).toBe(false);
    expect(r.error!.issues[0].message).toBe('Add a note when the category is Other');
  });

  it('accepts OTHER when notes are supplied', () => {
    const parsed = ledgerEntrySchema.parse({ ...validEntry, category: 'OTHER', notes: 'Diesel top-up' });
    expect(parsed.notes).toBe('Diesel top-up');
  });

  it('normalises blank notes to null', () => {
    expect(ledgerEntrySchema.parse({ ...validEntry, notes: '  ' }).notes).toBeNull();
  });

  it('rejects a blank category', () => {
    expect(ledgerEntrySchema.safeParse({ ...validEntry, category: '' }).success).toBe(false);
  });
});

describe('ledgerEntrySchema — recording on another partner\'s behalf', () => {
  it('accepts paidById on an own-pocket expenditure', () => {
    const parsed = ledgerEntrySchema.parse({ ...validEntry, source: 'OWN_POCKET', paidById: 'partner-suresh' });
    expect(parsed.paidById).toBe('partner-suresh');
  });

  it('leaves paidById undefined when not supplied', () => {
    expect(ledgerEntrySchema.parse(validEntry).paidById).toBeNull();
  });

  it('rejects paidById when the money came from farm income', () => {
    const r = ledgerEntrySchema.safeParse({ ...validEntry, source: 'FARM_INCOME', paidById: 'partner-suresh' });
    expect(r.success).toBe(false);
    expect(r.error!.issues[0].message).toBe("Only money paid by a partner can be recorded on another partner's behalf");
  });

  it('treats a blank paidById as not supplied', () => {
    expect(ledgerEntrySchema.parse({ ...validEntry, paidById: '' }).paidById).toBeNull();
  });
});

describe('new expense categories', () => {
  it('rejects an unknown category on an expenditure', () => {
    const r = ledgerEntrySchema.safeParse({ ...validEntry, category: 'SEEDS' });
    expect(r.success).toBe(false);
    expect(r.error!.issues.map((i) => i.message)).toContain('Pick a category from the list.');
  });

  it('accepts a FUEL expenditure paid from farm money', () => {
    const r = ledgerEntrySchema.safeParse({ ...validEntry, category: 'FUEL', source: 'FARM_INCOME' });
    expect(r.success).toBe(true);
  });
});

describe('FUND_SOURCE_LABELS', () => {
  it('has a label for every fund source, including retired ones', () => {
    // Guards the display bug where a third source fell through a binary
    // ternary and rendered as "Loan Funds".
    for (const source of ['OWN_POCKET', 'FARM_INCOME', 'LOAN_FUNDS'] as const) {
      expect(FUND_SOURCE_LABELS[source]).toBeTruthy();
    }
  });

  it('does not label farm income as loan funds', () => {
    expect(FUND_SOURCE_LABELS.FARM_INCOME).not.toMatch(/loan/i);
  });
});

describe('ledgerEntrySchema — plain-language errors', () => {
  it('asks who paid when the source is missing', () => {
    const r = ledgerEntrySchema.safeParse({ ...validEntry, source: null });
    expect(r.error!.issues.map((i) => i.message)).toContain('Choose who paid: farm money or a partner');
  });

  it('asks for a note when the category is Other', () => {
    const r = ledgerEntrySchema.safeParse({ ...validEntry, category: 'OTHER', notes: null });
    expect(r.error!.issues.map((i) => i.message)).toContain('Add a note when the category is Other');
  });
});

describe('ledgerEntryEditSchema', () => {
  it('keeps an older category that is no longer in the list when it is unchanged', () => {
    const parsed = ledgerEntryEditSchema('FERTILIZER').safeParse({ ...validEntry, category: 'FERTILIZER' });
    expect(parsed.success).toBe(true);
  });

  it('still refuses switching to a category outside the list', () => {
    const parsed = ledgerEntryEditSchema('FERTILIZER').safeParse({ ...validEntry, category: 'LABOR' });
    expect(parsed.success).toBe(false);
  });
});
