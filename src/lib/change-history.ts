import type { AuditLog } from '@prisma/client';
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
