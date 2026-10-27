import { describe, it, expect } from 'vitest';
import { diffFields, snapshotOf, formatFieldValue, PAYMENT_FIELDS, type FieldSpec } from '@/lib/change-log';

const AMOUNT: FieldSpec[] = [{ key: 'amount', label: 'Amount', kind: 'money' }];
const NOTES: FieldSpec[] = [{ key: 'notes', label: 'Notes', kind: 'text' }];
const MODE: FieldSpec[] = [{ key: 'mode', label: 'Mode', kind: 'mode' }];

describe('diffFields', () => {
  it('ignores the same amount written differently', () => {
    expect(diffFields({ amount: 9000 }, { amount: '9000.00' }, AMOUNT)).toEqual([]);
  });

  it('records changed fields as display text, in field order', () => {
    expect(
      diffFields(
        { amount: 9000, date: new Date(Date.UTC(2026, 9, 15)) },
        { amount: 10000, date: new Date(Date.UTC(2026, 9, 16)) },
        PAYMENT_FIELDS,
      ),
    ).toEqual([
      { field: 'amount', label: 'Amount', before: '₹9,000', after: '₹10,000' },
      { field: 'date', label: 'Date', before: '15 Oct 2026', after: '16 Oct 2026' },
    ]);
  });

  it('treats empty and missing text as the same', () => {
    expect(diffFields({ notes: null }, { notes: '' }, NOTES)).toEqual([]);
    expect(diffFields({ notes: 'a' }, { notes: ' a ' }, NOTES)).toEqual([]);
  });

  it('shows payment modes by their labels', () => {
    expect(diffFields({ mode: 'UPI' }, { mode: 'CASH' }, MODE)).toEqual([
      { field: 'mode', label: 'Mode', before: 'UPI', after: 'Cash' },
    ]);
  });

  it('shows a cleared value as a dash', () => {
    expect(diffFields({ notes: 'late' }, { notes: null }, NOTES)).toEqual([
      { field: 'notes', label: 'Notes', before: 'late', after: '—' },
    ]);
  });
});

describe('snapshotOf', () => {
  it('lists the filled-in fields of a deleted entry', () => {
    expect(
      snapshotOf(
        { amount: 5000, mode: 'UPI', date: new Date(Date.UTC(2026, 9, 20)), reference: null, notes: '' },
        PAYMENT_FIELDS,
      ),
    ).toEqual([
      { label: 'Amount', value: '₹5,000' },
      { label: 'Date', value: '20 Oct 2026' },
      { label: 'Mode', value: 'UPI' },
    ]);
  });
});

describe('formatFieldValue', () => {
  it('formats quantities, units and fund sources', () => {
    expect(formatFieldValue('qty', 62.375)).toBe('62.375');
    expect(formatFieldValue('unit', 'KG')).toBe('kg');
    expect(formatFieldValue('unit', 'PIECE')).toBe('piece');
    expect(formatFieldValue('source', 'FARM_INCOME')).toBe('Farm money');
  });
});
