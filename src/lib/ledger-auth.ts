import type { ZodError } from 'zod';

/** Result contract for ledger server actions, mirroring the ERP actions. */
export type LedgerResult = { ok: true } | { ok: false; error: string };

/**
 * Only partners and admins may write to the partner ledger. Every other role
 * (VIEWER, SALES, …) exists for the ERP and has no business here.
 */
export function assertLedgerWriter(role: string | undefined): boolean {
  return role === 'ADMIN' || role === 'PARTNER';
}

/** First human-readable validation message from a Zod error. */
export function firstError(error: ZodError): string {
  return error.issues[0]?.message ?? 'Invalid data';
}

/**
 * Who may edit or delete an entry: an admin, or the partner who recorded it.
 * One partner can never change another partner's entry. Legacy ledger rows
 * have no recorder and belong to the credited partner.
 */
export function canModifyEntry(
  user: { id: string; role?: string },
  entry: { recordedById: string | null; partnerId?: string | null },
): boolean {
  if (user.role === 'ADMIN') return true;
  return (entry.recordedById ?? entry.partnerId) === user.id;
}
