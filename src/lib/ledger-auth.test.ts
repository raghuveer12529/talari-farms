import { describe, it, expect } from 'vitest';
import { canModifyEntry, assertLedgerWriter } from '@/lib/ledger-auth';

const ADMIN = { id: 'u-admin', role: 'ADMIN' };
const SURESH = { id: 'u-suresh', role: 'PARTNER' };
const MAHESH = { id: 'u-mahesh', role: 'PARTNER' };
const RAGHU = { id: 'u-raghu', role: 'PARTNER' };

// Mahesh typed in an entry for money Suresh paid from his own pocket.
const onBehalf = { partnerId: SURESH.id, recordedById: MAHESH.id };
// An ordinary entry someone made for themselves (legacy rows have no recorder).
const selfMade = { partnerId: SURESH.id, recordedById: null };

describe('canModifyEntry', () => {
  it('lets the partner who recorded it change it', () => {
    expect(canModifyEntry(MAHESH, onBehalf)).toBe(true);
  });

  it('does not let the partner the money is credited to change an entry someone else recorded', () => {
    expect(canModifyEntry(SURESH, onBehalf)).toBe(false);
  });

  it('does not let an uninvolved partner change it', () => {
    expect(canModifyEntry(RAGHU, onBehalf)).toBe(false);
  });

  it('lets an admin change anything', () => {
    expect(canModifyEntry(ADMIN, onBehalf)).toBe(true);
  });

  it('treats the credited partner as owner of a legacy entry with no recorder', () => {
    expect(canModifyEntry(SURESH, selfMade)).toBe(true);
  });

  it('does not let a bystander change a legacy entry', () => {
    expect(canModifyEntry(MAHESH, selfMade)).toBe(false);
  });

  it('works for trade rows that only carry a recorder', () => {
    expect(canModifyEntry(SURESH, { recordedById: SURESH.id })).toBe(true);
  });
});

describe('assertLedgerWriter', () => {
  it('allows partners and admins', () => {
    expect(assertLedgerWriter('PARTNER')).toBe(true);
    expect(assertLedgerWriter('ADMIN')).toBe(true);
  });

  it('rejects ERP-only roles and missing roles', () => {
    expect(assertLedgerWriter('VIEWER')).toBe(false);
    expect(assertLedgerWriter('SALES')).toBe(false);
    expect(assertLedgerWriter(undefined)).toBe(false);
  });
});
