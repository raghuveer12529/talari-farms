'use server';

import { revalidatePath } from 'next/cache';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { logAudit } from '@/lib/audit';
import { assertLedgerWriter, firstError, type LedgerResult } from '@/lib/ledger-auth';
import { toNum } from '@/lib/serialize';
import { formatRupees } from '@/lib/trade';
import {
  clientRateSchema,
  clientSchema,
  deliverySchemaFor,
  paymentReceivedSchema,
  type ClientInput,
  type ClientRateInput,
  type DeliveryInput,
  type PaymentReceivedInput,
} from '@/lib/trade-schemas';
import * as service from '@/lib/sales-service';

function revalidateSales() {
  revalidatePath('/ledger');
  revalidatePath('/ledger/sales');
  revalidatePath('/ledger/sales/owed');
  revalidatePath('/ledger/partners');
}

async function writer(): Promise<{ ok: true; actor: service.Actor } | { ok: false; error: string }> {
  const session = await auth();
  if (!session?.user?.id) return { ok: false, error: 'Unauthorized' };
  if (!assertLedgerWriter(session.user.role)) {
    return { ok: false, error: 'You do not have permission to use the sales ledger.' };
  }
  return { ok: true, actor: { id: session.user.id, role: session.user.role as string } };
}

/** Rate the amount-vs-qty check should use: the client's current price (fruit only matters). */
async function clientRateFor(customerId: unknown, keep?: { customerId: string; rate: number | null }) {
  if (typeof customerId !== 'string') return null;
  if (keep && keep.customerId === customerId) return keep.rate;
  const c = await prisma.customer.findUnique({ where: { id: customerId } });
  return c?.rate == null ? null : toNum(c.rate);
}

export async function setClientRate(input: ClientRateInput): Promise<LedgerResult> {
  const w = await writer();
  if (!w.ok) return w;
  const parsed = clientRateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const res = await service.setClientRate(prisma, w.actor, parsed.data);
  if (!res.ok) return res;
  await logAudit({
    action: 'sales.rate.set',
    entity: 'Customer',
    entityId: parsed.data.customerId,
    summary: `Set client price ${formatRupees(parsed.data.rate)} per ${parsed.data.priceUnit === 'KG' ? 'kg' : 'piece'}`,
  });
  revalidateSales();
  return { ok: true };
}

export async function createClient(input: ClientInput): Promise<LedgerResult> {
  const w = await writer();
  if (!w.ok) return w;
  const parsed = clientSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const res = await service.createClient(prisma, w.actor, parsed.data);
  if (!res.ok) return res;
  await logAudit({
    action: 'sales.client.create',
    entity: 'Customer',
    entityId: res.id ?? '',
    summary: `Added client ${parsed.data.name}`,
  });
  revalidateSales();
  return { ok: true };
}

export async function createDelivery(input: DeliveryInput): Promise<LedgerResult> {
  const w = await writer();
  if (!w.ok) return w;
  const rate = await clientRateFor((input as { customerId?: unknown } | null)?.customerId);
  const parsed = deliverySchemaFor(rate).safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const res = await service.createDelivery(prisma, w.actor, parsed.data);
  if (!res.ok) return res;
  await logAudit({
    action: 'sales.delivery.create',
    entity: 'Delivery',
    entityId: res.id,
    summary: `Delivery ${parsed.data.product} ${formatRupees(parsed.data.amount)}`,
  });
  revalidateSales();
  return { ok: true };
}

export async function updateDelivery(id: string, input: DeliveryInput): Promise<LedgerResult> {
  const w = await writer();
  if (!w.ok) return w;
  const existing = await prisma.delivery.findUnique({ where: { id } });
  const keep =
    existing && existing.product === 'FRUIT_SALES'
    ? { customerId: existing.customerId, rate: existing.rate == null ? null : toNum(existing.rate) }
    : undefined;
  const rate = await clientRateFor((input as { customerId?: unknown } | null)?.customerId, keep);
  const parsed = deliverySchemaFor(rate).safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const res = await service.updateDelivery(prisma, w.actor, id, parsed.data);
  if (!res.ok) return res;
  await logAudit({
    action: 'sales.delivery.update',
    entity: 'Delivery',
    entityId: id,
    summary: `Updated delivery ${parsed.data.product} ${formatRupees(parsed.data.amount)}`,
  });
  revalidateSales();
  return { ok: true };
}

export async function deleteDelivery(id: string): Promise<LedgerResult> {
  const w = await writer();
  if (!w.ok) return w;
  const res = await service.deleteDelivery(prisma, w.actor, id);
  if (!res.ok) return res;
  await logAudit({ action: 'sales.delivery.delete', entity: 'Delivery', entityId: id, summary: 'Deleted delivery' });
  revalidateSales();
  return { ok: true };
}

export async function recordPaymentReceived(
  deliveryId: string,
  input: PaymentReceivedInput,
): Promise<LedgerResult> {
  const w = await writer();
  if (!w.ok) return w;
  const parsed = paymentReceivedSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };

  const res = await service.recordPaymentReceived(prisma, w.actor, deliveryId, parsed.data);
  if (!res.ok) return res;
  await logAudit({
    action: 'sales.payment.record',
    entity: 'DeliveryPayment',
    entityId: res.id,
    summary: `Payment received ${formatRupees(parsed.data.amount)} against delivery ${deliveryId}`,
  });
  revalidateSales();
  return { ok: true };
}

export async function deletePaymentReceived(paymentId: string): Promise<LedgerResult> {
  const w = await writer();
  if (!w.ok) return w;
  const res = await service.deletePaymentReceived(prisma, w.actor, paymentId);
  if (!res.ok) return res;
  await logAudit({
    action: 'sales.payment.delete',
    entity: 'DeliveryPayment',
    entityId: paymentId,
    summary: 'Deleted payment received',
  });
  revalidateSales();
  return { ok: true };
}
