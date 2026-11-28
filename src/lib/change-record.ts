import type { Prisma } from '@prisma/client';
import { diffFields, type FieldChange, type FieldSpec, type SnapshotLine } from '@/lib/change-log';

type Actor = { id: string; role: string; name?: string };

interface ChangeInput {
  action: string; // e.g. "sales.payment.update"
  entity: string; // e.g. "DeliveryPayment"
  entityId: string;
  /** The delivery or purchase this belongs to; null for expenses, rates, farmers. */
  parentId: string | null;
  summary: string;
  changes?: FieldChange[];
  snapshot?: SnapshotLine[];
}

/**
 * Write one history record inside the caller's transaction. Unlike logAudit this
 * is not best-effort: if it fails, it throws and the change it describes rolls back.
 */
export async function recordChange(tx: Prisma.TransactionClient, actor: Actor, input: ChangeInput): Promise<void> {
  // The session already carries the name; only look it up when it doesn't (one fewer round trip).
  const user = actor.name ? null : await tx.user.findUnique({ where: { id: actor.id }, select: { name: true, email: true } });
  const metadata = input.changes ? { changes: input.changes } : input.snapshot ? { snapshot: input.snapshot } : undefined;
  await tx.auditLog.create({
    data: {
      userId: actor.id,
      userName: actor.name ?? user?.name ?? user?.email ?? 'unknown',
      userRole: actor.role,
      action: input.action,
      entity: input.entity,
      entityId: input.entityId,
      parentId: input.parentId,
      summary: input.summary,
      metadata: metadata as unknown as Prisma.InputJsonValue | undefined,
    },
  });
}

/** Record an edit's changed fields; writes nothing and returns false when nothing changed. */
export async function recordEdit(
  tx: Prisma.TransactionClient,
  actor: Actor,
  input: Omit<ChangeInput, 'changes' | 'snapshot'> & {
    before: Record<string, unknown>;
    after: Record<string, unknown>;
    fields: FieldSpec[];
  },
): Promise<boolean> {
  const { before, after, fields, ...rest } = input;
  const changes = diffFields(before, after, fields);
  if (changes.length === 0) return false;
  await recordChange(tx, actor, { ...rest, changes });
  return true;
}
