'use server';

import { revalidatePath } from 'next/cache';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { logAudit } from '@/lib/audit';
import { assertLedgerWriter, firstError, type LedgerResult } from '@/lib/ledger-auth';
import { toNum } from '@/lib/serialize';
import { formatRupees } from '@/lib/trade';
import {
  farmerSchema,
  paymentMadeSchema,
  purchaseSchemaFor,
  type FarmerInput,
  type PaymentMadeInput,
  type PurchaseInput,
} from '@/lib/trade-schemas';
import * as service from '@/lib/buying-service';

function revalidateBuying() {
  revalidatePath('/ledger');
  revalidatePath('/ledger/buying');
  revalidatePath('/ledger/buying/owed');
  revalidatePath('/ledger/partners');
}

async function writer(): Promise<{ ok: true; actor: service.Actor } | { ok: false; error: string }> {
  const session = await auth();
  if (!session?.user?.id) return { ok: false, error: 'Unauthorized' };
  if (!assertLedgerWriter(session.user.role)) {
    return { ok: false, error: 'You do not have permission to use the buying ledger.' };
  }
  return { ok: true, actor: { id: session.user.id, role: session.user.role as string } };
}

/** Rate the amount-vs-qty check should use: the farmer's current price, or the purchase's own when unchanged. */
async function farmerRateFor(farmerId: unknown, keep?: { farmerId: string; rate: number }) {
  if (typeof farmerId !== 'string') return 0;
  if (keep && keep.farmerId === farmerId) return keep.rate;
  const f = await prisma.farmer.findUnique({ where: { id: farmerId } });
  return f ? toNum(f.rate) : 0;
}

export async function createFarmer(input: FarmerInput): Promise<LedgerResult> {
  const w = await writer();
  if (!w.ok) return w;
  const parsed = farmerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const res = await service.createFarmer(prisma, w.actor, parsed.data);
  if (!res.ok) return res;
  await logAudit({
    action: 'buying.farmer.create',
    entity: 'Farmer',
    entityId: res.id,
    summary: `Added farmer ${parsed.data.name}`,
  });
  revalidateBuying();
  return { ok: true };
}

export async function updateFarmer(id: string, input: FarmerInput): Promise<LedgerResult> {
  const w = await writer();
  if (!w.ok) return w;
  const parsed = farmerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const res = await service.updateFarmer(prisma, w.actor, id, parsed.data);
  if (!res.ok) return res;
  await logAudit({
    action: 'buying.farmer.update',
    entity: 'Farmer',
    entityId: id,
    summary: `Updated farmer ${parsed.data.name}`,
  });
  revalidateBuying();
  return { ok: true };
}

export async function deleteFarmer(id: string): Promise<LedgerResult> {
  const w = await writer();
  if (!w.ok) return w;
  const res = await service.deleteFarmer(prisma, w.actor, id);
  if (!res.ok) return res;
  await logAudit({ action: 'buying.farmer.delete', entity: 'Farmer', entityId: id, summary: 'Deleted farmer' });
  revalidateBuying();
  return { ok: true };
}

export async function createPurchase(input: PurchaseInput): Promise<LedgerResult> {
  const w = await writer();
  if (!w.ok) return w;
  const rate = await farmerRateFor((input as { farmerId?: unknown } | null)?.farmerId);
  const parsed = purchaseSchemaFor(rate).safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const res = await service.createPurchase(prisma, w.actor, parsed.data);
  if (!res.ok) return res;
  await logAudit({
    action: 'buying.purchase.create',
    entity: 'Purchase',
    entityId: res.id,
    summary: `Purchase ${formatRupees(parsed.data.amount)}`,
  });
  revalidateBuying();
  return { ok: true };
}

export async function updatePurchase(id: string, input: PurchaseInput): Promise<LedgerResult> {
  const w = await writer();
  if (!w.ok) return w;
  const existing = await prisma.purchase.findUnique({ where: { id } });
  const keep = existing ? { farmerId: existing.farmerId, rate: toNum(existing.rate) } : undefined;
  const rate = await farmerRateFor((input as { farmerId?: unknown } | null)?.farmerId, keep);
  const parsed = purchaseSchemaFor(rate).safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const res = await service.updatePurchase(prisma, w.actor, id, parsed.data);
  if (!res.ok) return res;
  await logAudit({
    action: 'buying.purchase.update',
    entity: 'Purchase',
    entityId: id,
    summary: `Updated purchase ${formatRupees(parsed.data.amount)}`,
  });
  revalidateBuying();
  return { ok: true };
}

export async function deletePurchase(id: string): Promise<LedgerResult> {
  const w = await writer();
  if (!w.ok) return w;
  const res = await service.deletePurchase(prisma, w.actor, id);
  if (!res.ok) return res;
  await logAudit({ action: 'buying.purchase.delete', entity: 'Purchase', entityId: id, summary: 'Deleted purchase' });
  revalidateBuying();
  return { ok: true };
}

export async function recordPaymentMade(purchaseId: string, input: PaymentMadeInput): Promise<LedgerResult> {
  const w = await writer();
  if (!w.ok) return w;
  const parsed = paymentMadeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const res = await service.recordPaymentMade(prisma, w.actor, purchaseId, parsed.data);
  if (!res.ok) return res;
  await logAudit({
    action: 'buying.payment.record',
    entity: 'PurchasePayment',
    entityId: res.id,
    summary: `Payment made ${formatRupees(parsed.data.amount)} against purchase ${purchaseId}`,
  });
  revalidateBuying();
  return { ok: true };
}

export async function deletePaymentMade(paymentId: string): Promise<LedgerResult> {
  const w = await writer();
  if (!w.ok) return w;
  const res = await service.deletePaymentMade(prisma, w.actor, paymentId);
  if (!res.ok) return res;
  await logAudit({
    action: 'buying.payment.delete',
    entity: 'PurchasePayment',
    entityId: paymentId,
    summary: 'Deleted payment made',
  });
  revalidateBuying();
  return { ok: true };
}
