import type { Prisma } from '@prisma/client';
import type { prisma } from '@/lib/prisma';
import type { LedgerResult } from '@/lib/ledger-auth';
import { assertLedgerWriter, canModifyEntry } from '@/lib/ledger-auth';
import { CLIENT_RATE_FIELDS, DELIVERY_FIELDS, PAYMENT_FIELDS, snapshotOf } from '@/lib/change-log';
import { recordChange, recordEdit } from '@/lib/change-record';
import { getFarmFundsTotals, incomeDeletionOverdraws, lockFarmFunds, TX_OPTIONS } from '@/lib/ledger-pools';
import { toNum } from '@/lib/serialize';
import {
  balanceLeft,
  checkTradeDelete,
  checkTradeEdit,
  exceedsBalance,
  formatRupees,
  noteDate,
  paymentEditExceeds,
  paymentNote,
} from '@/lib/trade';
import type {
  ClientInput,
  ClientRateInput,
  DeliveryInput,
  PaymentEditInput,
  PaymentReceivedInput,
} from '@/lib/trade-schemas';

export type Db = typeof prisma;
/** `name` comes from the login session, so history records needn't look it up. */
export type Actor = { id: string; role: string; name?: string };
type Result = Promise<LedgerResult & { id?: string }>;

const NO_PERMISSION = 'You do not have permission to do this.';

/** Row lock on a delivery so payments/edits/deletes on it run one at a time. */
async function lockDelivery(tx: Prisma.TransactionClient, id: string): Promise<void> {
  await tx.$executeRaw`SELECT id FROM "Delivery" WHERE id = ${id} FOR UPDATE`;
}

async function paidFor(tx: Prisma.TransactionClient, deliveryId: string): Promise<number> {
  const agg = await tx.deliveryPayment.aggregate({
    where: { deliveryId },
    _sum: { amount: true },
  });
  return toNum(agg._sum.amount);
}

export async function setClientRate(db: Db, actor: Actor, input: ClientRateInput): Result {
  if (actor.role !== 'ADMIN') return { ok: false, error: 'Only an admin can set client prices.' };
  return db.$transaction(async (tx) => {
    const customer = await tx.customer.findUnique({
      where: { id: input.customerId },
    });
    if (!customer) return { ok: false as const, error: 'Client not found.' };
    await tx.customer.update({
      where: { id: input.customerId },
      data: { priceUnit: input.priceUnit, rate: input.rate },
    });
    await recordEdit(tx, actor, {
      action: 'sales.rate.set',
      entity: 'Customer',
      entityId: customer.id,
      parentId: null,
      summary: `Changed rate · ${customer.companyName}`,
      before: { unit: customer.priceUnit, rate: customer.rate },
      after: { unit: input.priceUnit, rate: input.rate },
      fields: CLIENT_RATE_FIELDS,
    });
    return { ok: true as const, id: input.customerId };
  }, TX_OPTIONS);
}

export async function createClient(db: Db, actor: Actor, input: ClientInput): Result {
  if (actor.role !== 'ADMIN') return { ok: false, error: 'Only an admin can add clients.' };
  const existing = await db.customer.findFirst({
    where: { companyName: { equals: input.name, mode: 'insensitive' } },
    select: { id: true },
  });
  if (existing) return { ok: false, error: 'A client with this name already exists.' };
  const created = await db.customer.create({
    data: { companyName: input.name, phone: input.phone, priceUnit: input.priceUnit, rate: input.rate },
  });
  return { ok: true, id: created.id };
}

export async function createDelivery(db: Db, actor: Actor, input: DeliveryInput): Result {
  if (!assertLedgerWriter(actor.role)) return { ok: false, error: NO_PERMISSION };
  const customer = await db.customer.findUnique({
    where: { id: input.customerId },
  });
  if (!customer) return { ok: false, error: 'Client not found.' };

  let unit: 'KG' | 'PIECE' | null = null;
  let rate: number | null = null;
  if (input.product === 'FRUIT_SALES') {
    if (!customer.priceUnit || customer.rate == null) {
      return { ok: false, error: 'Set a price for this client first.' };
    }
    unit = customer.priceUnit;
    rate = toNum(customer.rate);
  }

  const created = await db.delivery.create({
    data: {
      customerId: input.customerId,
      date: input.date,
      product: input.product,
      acceptedQty: input.acceptedQty,
      rejectedQty: input.rejectedQty ?? null,
      unit,
      rate,
      amount: input.amount,
      notes: input.notes,
      recordedById: actor.id,
    },
  });
  return { ok: true, id: created.id };
}

export async function updateDelivery(db: Db, actor: Actor, id: string, input: DeliveryInput): Result {
  if (!assertLedgerWriter(actor.role)) return { ok: false, error: NO_PERMISSION };
  return db.$transaction(async (tx) => {
    await lockDelivery(tx, id);
    const delivery = await tx.delivery.findUnique({ where: { id }, include: { customer: true } });
    if (!delivery) return { ok: false as const, error: 'Delivery not found.' };
    if (!canModifyEntry(actor, delivery)) {
      return {
        ok: false as const,
        error: 'You can only edit deliveries you recorded.',
      };
    }

    const paid = await paidFor(tx, id);
    const problem = checkTradeEdit(
      {
        partyId: delivery.customerId,
        date: delivery.date,
        product: delivery.product,
      },
      {
        partyId: input.customerId,
        date: input.date,
        product: input.product,
        amount: input.amount,
      },
      paid,
    );
    if (problem) return { ok: false as const, error: problem };

    const customer =
      input.customerId === delivery.customerId
        ? delivery.customer
        : await tx.customer.findUnique({ where: { id: input.customerId } });
    if (!customer) return { ok: false as const, error: 'Client not found.' };

    let unit = null as 'KG' | 'PIECE' | null;
    let rate: number | null = null;
    if (input.product === 'FRUIT_SALES') {
      if (input.customerId === delivery.customerId && delivery.unit && delivery.rate != null) {
        unit = delivery.unit;
        rate = toNum(delivery.rate);
      } else {
        if (!customer.priceUnit || customer.rate == null) {
          return {
            ok: false as const,
            error: 'Set a price for this client first.',
          };
        }
        unit = customer.priceUnit;
        rate = toNum(customer.rate);
      }
    }

    await tx.delivery.update({
      where: { id },
      data: {
        customerId: input.customerId,
        date: input.date,
        product: input.product,
        acceptedQty: input.acceptedQty,
        rejectedQty: input.rejectedQty ?? null,
        unit,
        rate,
        amount: input.amount,
        notes: input.notes,
      },
    });
    await recordEdit(tx, actor, {
      action: 'sales.delivery.update',
      entity: 'Delivery',
      entityId: id,
      parentId: id,
      summary: `Edited delivery · ${customer.companyName}, ${noteDate(input.date)}`,
      before: { ...delivery, client: delivery.customer.companyName },
      after: { ...input, client: customer.companyName, unit, rate },
      fields: DELIVERY_FIELDS,
    });
    return { ok: true as const, id };
  }, TX_OPTIONS);
}

export async function deleteDelivery(db: Db, actor: Actor, id: string): Result {
  if (!assertLedgerWriter(actor.role)) return { ok: false, error: NO_PERMISSION };
  return db.$transaction(async (tx) => {
    await lockDelivery(tx, id);
    const delivery = await tx.delivery.findUnique({ where: { id }, include: { customer: true } });
    if (!delivery) return { ok: false as const, error: 'Delivery not found.' };
    if (!canModifyEntry(actor, delivery)) {
      return {
        ok: false as const,
        error: 'You can only delete deliveries you recorded.',
      };
    }
    const count = await tx.deliveryPayment.count({ where: { deliveryId: id } });
    const problem = checkTradeDelete(count);
    if (problem) return { ok: false as const, error: problem };
    await recordChange(tx, actor, {
      action: 'sales.delivery.delete',
      entity: 'Delivery',
      entityId: id,
      parentId: id,
      summary: `Deleted delivery · ${delivery.customer.companyName}, ${noteDate(delivery.date)}`,
      snapshot: snapshotOf({ ...delivery, client: delivery.customer.companyName }, DELIVERY_FIELDS),
    });
    await tx.delivery.delete({ where: { id } });
    return { ok: true as const, id };
  }, TX_OPTIONS);
}

export async function recordPaymentReceived(
  db: Db,
  actor: Actor,
  deliveryId: string,
  input: PaymentReceivedInput,
): Result {
  if (!assertLedgerWriter(actor.role)) return { ok: false, error: NO_PERMISSION };
  return db.$transaction(async (tx) => {
    await lockDelivery(tx, deliveryId);
    const delivery = await tx.delivery.findUnique({
      where: { id: deliveryId },
      include: { customer: true },
    });
    if (!delivery) return { ok: false as const, error: 'Delivery not found.' };

    const paid = await paidFor(tx, deliveryId);
    if (exceedsBalance(input.amount, toNum(delivery.amount), paid)) {
      return {
        ok: false as const,
        error: `Only ${formatRupees(balanceLeft(toNum(delivery.amount), paid))} is left to pay on this delivery.`,
      };
    }

    const entry = await tx.ledgerEntry.create({
      data: {
        type: 'INCOME',
        amount: input.amount,
        date: input.date,
        category: delivery.product,
        source: null,
        partnerId: actor.id,
        recordedById: actor.id,
        notes: paymentNote(delivery.customer.companyName, delivery.date),
      },
    });
    const payment = await tx.deliveryPayment.create({
      data: {
        deliveryId,
        amount: input.amount,
        date: input.date,
        mode: input.mode,
        reference: input.reference,
        notes: input.notes,
        ledgerEntryId: entry.id,
        recordedById: actor.id,
      },
    });
    return { ok: true as const, id: payment.id };
  }, TX_OPTIONS);
}

export async function deletePaymentReceived(db: Db, actor: Actor, paymentId: string): Result {
  if (!assertLedgerWriter(actor.role)) return { ok: false, error: NO_PERMISSION };
  return db.$transaction(async (tx) => {
    await lockFarmFunds(tx);
    const peek = await tx.deliveryPayment.findUnique({
      where: { id: paymentId },
      select: { deliveryId: true },
    });
    if (!peek) return { ok: false as const, error: 'Payment not found.' };
    await lockDelivery(tx, peek.deliveryId);
    const payment = await tx.deliveryPayment.findUnique({
      where: { id: paymentId },
      include: { delivery: { include: { customer: true } } },
    });
    if (!payment) return { ok: false as const, error: 'Payment not found.' };
    if (!canModifyEntry(actor, payment)) {
      return {
        ok: false as const,
        error: 'You can only delete payments you recorded.',
      };
    }

    const { totalIncome, spent } = await getFarmFundsTotals(tx);
    if (incomeDeletionOverdraws(totalIncome, spent, toNum(payment.amount))) {
      return {
        ok: false as const,
        error:
          'Cannot delete this income — farm money has already been spent against it. Remove those expenditures first.',
      };
    }

    await recordChange(tx, actor, {
      action: 'sales.payment.delete',
      entity: 'DeliveryPayment',
      entityId: paymentId,
      parentId: payment.deliveryId,
      summary: `Deleted payment · ${payment.delivery.customer.companyName}, delivery on ${noteDate(payment.delivery.date)}`,
      snapshot: snapshotOf(payment, PAYMENT_FIELDS),
    });
    await tx.deliveryPayment.delete({ where: { id: paymentId } });
    await tx.ledgerEntry.delete({ where: { id: payment.ledgerEntryId } });
    return { ok: true as const, id: paymentId };
  }, TX_OPTIONS);
}

export async function updatePaymentReceived(db: Db, actor: Actor, paymentId: string, input: PaymentEditInput): Result {
  if (!assertLedgerWriter(actor.role)) return { ok: false, error: NO_PERMISSION };
  return db.$transaction(async (tx) => {
    // Lowering income can overdraw farm money, so lock it first (same order as delete).
    await lockFarmFunds(tx);
    const peek = await tx.deliveryPayment.findUnique({ where: { id: paymentId }, select: { deliveryId: true } });
    if (!peek) return { ok: false as const, error: 'Payment not found.' };
    await lockDelivery(tx, peek.deliveryId);
    const payment = await tx.deliveryPayment.findUnique({
      where: { id: paymentId },
      include: { delivery: { include: { customer: true } } },
    });
    if (!payment) return { ok: false as const, error: 'Payment not found.' };
    if (!canModifyEntry(actor, payment)) {
      return { ok: false as const, error: 'You can only change payments you recorded.' };
    }

    const oldAmount = toNum(payment.amount);
    const tradeAmount = toNum(payment.delivery.amount);
    const paid = await paidFor(tx, payment.deliveryId);
    if (paymentEditExceeds(input.amount, oldAmount, tradeAmount, paid)) {
      return {
        ok: false as const,
        error: `Only ${formatRupees(balanceLeft(tradeAmount, paid - oldAmount))} is left to pay on this delivery.`,
      };
    }
    if (input.amount < oldAmount) {
      const { totalIncome, spent } = await getFarmFundsTotals(tx);
      if (incomeDeletionOverdraws(totalIncome, spent, oldAmount - input.amount)) {
        return {
          ok: false as const,
          error: 'Cannot lower this income — farm money has already been spent against it. Remove those expenditures first.',
        };
      }
    }

    await tx.deliveryPayment.update({
      where: { id: paymentId },
      data: { amount: input.amount, date: input.date, mode: input.mode, reference: input.reference, notes: input.notes },
    });
    await tx.ledgerEntry.update({
      where: { id: payment.ledgerEntryId },
      data: { amount: input.amount, date: input.date },
    });
    await recordEdit(tx, actor, {
      action: 'sales.payment.update',
      entity: 'DeliveryPayment',
      entityId: paymentId,
      parentId: payment.deliveryId,
      summary: `Edited payment · ${payment.delivery.customer.companyName}, delivery on ${noteDate(payment.delivery.date)}`,
      before: payment,
      after: input,
      fields: PAYMENT_FIELDS,
    });
    return { ok: true as const, id: paymentId };
  }, TX_OPTIONS);
}
