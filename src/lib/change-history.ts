import { Prisma, type AuditLog } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import type { FieldChange, SnapshotLine } from '@/lib/change-log';

export interface ChangeRow {
  id: string;
  at: Date;
  who: string;
  verb: 'edited' | 'deleted' | 'changed';
  /** e.g. "payment · TEST – Cafe BLR, delivery on 15 Oct 2026" */
  what: string;
  summary: string;
  /** "Amount ₹9,000 → ₹10,000" per edited field, or one line of what a deleted entry was. */
  lines: string[];
  entity: string;
  entityId: string | null;
  parentId: string | null;
  action: string;
}

type LogRow = Pick<
  AuditLog,
  'id' | 'userName' | 'action' | 'entity' | 'entityId' | 'parentId' | 'summary' | 'createdAt'
> & { metadata: unknown };

function verbOf(action: string): ChangeRow['verb'] {
  if (action.endsWith('.delete')) return 'deleted';
  if (action.endsWith('.update')) return 'edited';
  return 'changed';
}

const TIME_PARTS = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

/** "28 Oct 2026, 4:12 pm" in India time, whatever timezone the server runs in. */
export function changeTime(d: Date): string {
  const p = Object.fromEntries(TIME_PARTS.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.day} ${p.month} ${p.year}, ${p.hour}:${p.minute} ${String(p.dayPeriod).toLowerCase()}`;
}

/** One history record as people read it. Old records without details get no lines. */
export function toChangeRow(log: LogRow): ChangeRow {
  const meta = (log.metadata ?? {}) as { changes?: FieldChange[]; snapshot?: SnapshotLine[] };
  const lines = meta.changes
    ? meta.changes.map((c) => `${c.label} ${c.before} → ${c.after}`)
    : meta.snapshot
      ? [meta.snapshot.map((l) => l.value).join(' · ')]
      : [];
  // Summaries read "Edited payment · …"; drop the leading verb since the row shows its own.
  const what = log.summary.replace(/^(Edited|Deleted|Changed)\s+/, '');
  return {
    id: log.id,
    at: log.createdAt,
    who: log.userName,
    verb: verbOf(log.action),
    what,
    summary: log.summary,
    lines,
    entity: log.entity,
    entityId: log.entityId,
    parentId: log.parentId,
    action: log.action,
  };
}

/** Edits and deletes of a delivery or purchase and its payments, newest first. */
export async function getItemHistory(parentId: string): Promise<ChangeRow[]> {
  const logs = await prisma.auditLog.findMany({
    where: { parentId, OR: [{ action: { endsWith: '.update' } }, { action: { endsWith: '.delete' } }] },
    orderBy: { createdAt: 'desc' },
  });
  return logs.map(toChangeRow);
}

/** Edits and deletes across the ledger with full details; older summary-only records are left out. */
const LEDGER_CHANGES: Prisma.AuditLogWhereInput = {
  OR: [{ action: { startsWith: 'sales.' } }, { action: { startsWith: 'buying.' } }, { action: { startsWith: 'ledger.entry.' } }],
  AND: [
    { OR: [{ action: { endsWith: '.update' } }, { action: { endsWith: '.delete' } }, { action: 'sales.rate.set' }] },
    { NOT: { metadata: { equals: Prisma.AnyNull } } },
  ],
};

export async function getChanges(opts: {
  userId?: string;
  page: number;
  pageSize: number;
}): Promise<{ rows: (ChangeRow & { href: string | null })[]; total: number }> {
  const where: Prisma.AuditLogWhereInput = opts.userId ? { ...LEDGER_CHANGES, userId: opts.userId } : LEDGER_CHANGES;
  const [logs, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (opts.page - 1) * opts.pageSize,
      take: opts.pageSize,
    }),
    prisma.auditLog.count({ where }),
  ]);

  // Link only to deliveries/purchases that still exist.
  const parentIds = [...new Set(logs.map((l) => l.parentId).filter((id): id is string => !!id))];
  const [deliveries, purchases] = await Promise.all([
    prisma.delivery.findMany({ where: { id: { in: parentIds } }, select: { id: true } }),
    prisma.purchase.findMany({ where: { id: { in: parentIds } }, select: { id: true } }),
  ]);
  const liveDeliveries = new Set(deliveries.map((d) => d.id));
  const livePurchases = new Set(purchases.map((p) => p.id));

  const hrefFor = (l: (typeof logs)[number]): string | null => {
    if (l.parentId && liveDeliveries.has(l.parentId)) return `/ledger/sales/${l.parentId}`;
    if (l.parentId && livePurchases.has(l.parentId)) return `/ledger/buying/${l.parentId}`;
    if (l.entity === 'Customer') return '/ledger/sales/clients';
    if (l.entity === 'Farmer') return '/ledger/buying/farmers';
    if (l.entity === 'LedgerEntry' && l.action.endsWith('.update')) return '/ledger/expenses';
    return null;
  };

  return { rows: logs.map((l) => ({ ...toChangeRow(l), href: hrefFor(l) })), total };
}
