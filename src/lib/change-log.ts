/** Pure helpers that turn ledger rows into display-ready before → after changes and snapshots. */

import { formatNumber } from '@/lib/format';
import { categoryLabel } from '@/lib/ledger-labels';
import { FUND_SOURCE_LABELS } from '@/lib/ledger-schemas';
import { PAYMENT_MODE_LABELS, formatRupees, noteDate } from '@/lib/trade';

export type FieldKind = 'money' | 'date' | 'text' | 'qty' | 'mode' | 'source' | 'unit' | 'category';

export interface FieldSpec {
  key: string;
  label: string;
  kind: FieldKind;
}

export interface FieldChange {
  field: string;
  label: string;
  before: string;
  after: string;
}

export interface SnapshotLine {
  label: string;
  value: string;
}

const EMPTY = '—';

/** A field's value as people read it: ₹9,000 · 16 Oct 2026 · UPI · Farm money · kg. */
export function formatFieldValue(kind: FieldKind, value: unknown): string {
  if (value === null || value === undefined) return EMPTY;
  const text = String(value).trim();
  if (text === '') return EMPTY;
  switch (kind) {
    case 'money':
      return formatRupees(Number(value));
    case 'date':
      return noteDate(value instanceof Date ? value : new Date(text));
    case 'qty':
      return formatNumber(Number(value), 3);
    case 'mode':
      return PAYMENT_MODE_LABELS[text as keyof typeof PAYMENT_MODE_LABELS] ?? text;
    case 'source':
      return FUND_SOURCE_LABELS[text as keyof typeof FUND_SOURCE_LABELS] ?? text;
    case 'unit':
      return text === 'KG' ? 'kg' : text === 'PIECE' ? 'piece' : text;
    case 'category':
      return categoryLabel(text);
    case 'text':
      return text;
  }
}

/** Only the fields whose displayed value differs, in `fields` order. */
export function diffFields(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  fields: FieldSpec[],
): FieldChange[] {
  const changes: FieldChange[] = [];
  for (const f of fields) {
    const b = formatFieldValue(f.kind, before[f.key]);
    const a = formatFieldValue(f.kind, after[f.key]);
    if (a !== b) changes.push({ field: f.key, label: f.label, before: b, after: a });
  }
  return changes;
}

/** What a deleted entry was: its filled-in fields, in `fields` order. */
export function snapshotOf(row: Record<string, unknown>, fields: FieldSpec[]): SnapshotLine[] {
  return fields
    .map((f) => ({ label: f.label, value: formatFieldValue(f.kind, row[f.key]) }))
    .filter((l) => l.value !== EMPTY);
}

export const DELIVERY_FIELDS: FieldSpec[] = [
  { key: 'client', label: 'Client', kind: 'text' },
  { key: 'date', label: 'Date', kind: 'date' },
  { key: 'product', label: 'Product', kind: 'category' },
  { key: 'acceptedQty', label: 'Quantity', kind: 'qty' },
  { key: 'rejectedQty', label: 'Rejected', kind: 'qty' },
  { key: 'rate', label: 'Rate', kind: 'money' },
  { key: 'amount', label: 'Amount', kind: 'money' },
  { key: 'notes', label: 'Notes', kind: 'text' },
];

export const PURCHASE_FIELDS: FieldSpec[] = [
  { key: 'farmer', label: 'Farmer', kind: 'text' },
  { key: 'date', label: 'Date', kind: 'date' },
  { key: 'acceptedQty', label: 'Quantity', kind: 'qty' },
  { key: 'rejectedQty', label: 'Rejected', kind: 'qty' },
  { key: 'rate', label: 'Rate', kind: 'money' },
  { key: 'amount', label: 'Amount', kind: 'money' },
  { key: 'notes', label: 'Notes', kind: 'text' },
];

export const PAYMENT_FIELDS: FieldSpec[] = [
  { key: 'amount', label: 'Amount', kind: 'money' },
  { key: 'date', label: 'Date', kind: 'date' },
  { key: 'mode', label: 'Mode', kind: 'mode' },
  { key: 'reference', label: 'Reference', kind: 'text' },
  { key: 'notes', label: 'Notes', kind: 'text' },
];

export const ENTRY_FIELDS: FieldSpec[] = [
  { key: 'amount', label: 'Amount', kind: 'money' },
  { key: 'date', label: 'Date', kind: 'date' },
  { key: 'category', label: 'Category', kind: 'category' },
  { key: 'source', label: 'Paid from', kind: 'source' },
  { key: 'paidBy', label: 'Paid by', kind: 'text' },
  { key: 'notes', label: 'Notes', kind: 'text' },
];

export const CLIENT_RATE_FIELDS: FieldSpec[] = [
  { key: 'unit', label: 'Unit', kind: 'unit' },
  { key: 'rate', label: 'Rate', kind: 'money' },
];

export const FARMER_FIELDS: FieldSpec[] = [
  { key: 'name', label: 'Name', kind: 'text' },
  { key: 'phone', label: 'Phone', kind: 'text' },
  { key: 'unit', label: 'Unit', kind: 'unit' },
  { key: 'rate', label: 'Rate', kind: 'money' },
  { key: 'notes', label: 'Notes', kind: 'text' },
];
