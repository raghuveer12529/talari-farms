import type { Prisma } from '@prisma/client';
import type { prisma } from '@/lib/prisma';
import type { LedgerResult } from '@/lib/ledger-auth';
import { assertLedgerWriter, canModifyEntry } from '@/lib/ledger-auth';
import { FARMER_PAYMENT_CATEGORY } from '@/lib/ledger-schemas';
import { FARMER_FIELDS, PAYMENT_FIELDS, PURCHASE_FIELDS, snapshotOf } from '@/lib/change-log';
import { recordChange, recordEdit } from '@/lib/change-record';
import { exceedsPool, farmFundsAvailable, getFarmFundsTotals, lockFarmFunds, TX_OPTIONS } from '@/lib/ledger-pools';
import { toNum } from '@/lib/serialize';
import {
  balanceLeft,
  checkTradeDelete,
  checkTradeEdit,
  exceedsBalance,
  farmerPaymentNote,
  formatRupees,
  noteDate,
  paymentEditExceeds,
} from '@/lib/trade';
import type { FarmerInput, PaymentEditInput, PaymentMadeInput, PurchaseInput } from '@/lib/trade-schemas';

export type Db = typeof prisma;
/** `name` comes from the login session, so history records needn't look it up. */
export type Actor = { id: string; role: string; name?: string };
type Result = Promise<LedgerResult & { id?: string }>;

const NO_PERMISSION = 'You do not have permission to do this.';
const ADMIN_ONLY = 'Only an admin can manage farmers.';

/** Row lock on a purchase so payments/edits/deletes on it run one at a time. */
async function lockPurchase(tx: Prisma.TransactionClient, id: string): Promise<void> {
  await tx.$executeRaw`SELECT id FROM "Purchase" WHERE id = ${id} FOR UPDATE`;
}

async function paidFor(tx: Prisma.TransactionClient, purchaseId: string): Promise<number> {
  const agg = await tx.purchasePayment.aggregate({
    where: { purchaseId },
    _sum: { amount: true },
  });
  return toNum(agg._sum.amount);
}

export async function createFarmer(db: Db, actor: Actor, input: FarmerInput): Result {
  if (actor.role !== 'ADMIN') return { ok: false, error: ADMIN_ONLY };
  const existing = await db.farmer.findUnique({ where: { name: input.name } });
  if (existing) return { ok: false, error: 'A farmer with this name already exists.' };
  const created = await db.farmer.create({
    data: {
      name: input.name,
      phone: input.phone,
      notes: input.notes,
      priceUnit: input.priceUnit,
      rate: input.rate,
    },
  });
  return { ok: true, id: created.id };
}

export async function updateFarmer(db: Db, actor: Actor, id: string, input: FarmerInput): Result {
  if (actor.role !== 'ADMIN') return { ok: false, error: ADMIN_ONLY };
  return db.$transaction(async (tx) => {
    const farmer = await tx.farmer.findUnique({ where: { id } });
    if (!farmer) return { ok: false as const, error: 'Farmer not found.' };
    const clash = await tx.farmer.findUnique({ where: { name: input.name } });
    if (clash && clash.id !== id) return { ok: false as const, error: 'A farmer with this name already exists.' };
    await tx.farmer.update({
      where: { id },
      data: {
        name: input.name,
        phone: input.phone,
        notes: input.notes,
        priceUnit: input.priceUnit,
        rate: input.rate,
      },
    });
    await recordEdit(tx, actor, {
      action: 'buying.farmer.update',
      entity: 'Farmer',
      entityId: id,
      parentId: null,
      summary: `Edited farmer · ${input.name}`,
      before: { ...farmer, unit: farmer.priceUnit },
      after: { ...input, unit: input.priceUnit },
      fields: FARMER_FIELDS,
    });
    return { ok: true as const, id };
  }, TX_OPTIONS);
}

export async function deleteFarmer(db: Db, actor: Actor, id: string): Result {
  if (actor.role !== 'ADMIN') return { ok: false, error: ADMIN_ONLY };
  const farmer = await db.farmer.findUnique({ where: { id } });
  if (!farmer) return { ok: false, error: 'Farmer not found.' };
  const count = await db.purchase.count({ where: { farmerId: id } });
  if (count > 0) return { ok: false, error: "This farmer has purchases, so they can't be deleted." };
  try {
    await db.$transaction(async (tx) => {
      await recordChange(tx, actor, {
        action: 'buying.farmer.delete',
        entity: 'Farmer',
        entityId: id,
        parentId: null,
        summary: `Deleted farmer · ${farmer.name}`,
        snapshot: snapshotOf({ ...farmer, unit: farmer.priceUnit }, FARMER_FIELDS),
      });
      await tx.farmer.delete({ where: { id } });
    }, TX_OPTIONS);
  } catch {
    // A purchase slipped in after the count; the RESTRICT foreign key refused the delete.
    return { ok: false, error: "This farmer has purchases, so they can't be deleted." };
  }
  return { ok: true, id };
}

export async function createPurchase(db: Db, actor: Actor, input: PurchaseInput): Result {
  if (!assertLedgerWriter(actor.role)) return { ok: false, error: NO_PERMISSION };
  const farmer = await db.farmer.findUnique({ where: { id: input.farmerId } });
  if (!farmer) return { ok: false, error: 'Farmer not found.' };

  const created = await db.purchase.create({
    data: {
      farmerId: input.farmerId,
      date: input.date,
      acceptedQty: input.acceptedQty,
      rejectedQty: input.rejectedQty ?? null,
      unit: farmer.priceUnit,
      rate: toNum(farmer.rate),
      amount: input.amount,
      notes: input.notes,
      recordedById: actor.id,
    },
  });
  return { ok: true, id: created.id };
}

export async function updatePurchase(db: Db, actor: Actor, id: string, input: PurchaseInput): Result {
  if (!assertLedgerWriter(actor.role)) return { ok: false, error: NO_PERMISSION };
  return db.$transaction(async (tx) => {
    await lockPurchase(tx, id);
    const purchase = await tx.purchase.findUnique({ where: { id }, include: { farmer: true } });
    if (!purchase) return { ok: false as const, error: 'Purchase not found.' };
    if (!canModifyEntry(actor, purchase)) {
      return { ok: false as const, error: 'You can only edit purchases you recorded.' };
    }

    const paid = await paidFor(tx, id);
    const problem = checkTradeEdit(
      { partyId: purchase.farmerId, date: purchase.date },
      { partyId: input.farmerId, date: input.date, amount: input.amount },
      paid,
    );
    if (problem) return { ok: false as const, error: problem };

    let farmer = purchase.farmer;
    let unit = purchase.unit;
    let rate = toNum(purchase.rate);
    if (input.farmerId !== purchase.farmerId) {
      const picked = await tx.farmer.findUnique({ where: { id: input.farmerId } });
      if (!picked) return { ok: false as const, error: 'Farmer not found.' };
      farmer = picked;
      unit = picked.priceUnit;
      rate = toNum(picked.rate);
    }

    await tx.purchase.update({
      where: { id },
      data: {
        farmerId: input.farmerId,
        date: input.date,
        acceptedQty: input.acceptedQty,
        rejectedQty: input.rejectedQty ?? null,
        unit,
        rate,
        amount: input.amount,
        notes: input.notes,
      },
    });
    await recordEdit(tx, actor, {
      action: 'buying.purchase.update',
      entity: 'Purchase',
      entityId: id,
      parentId: id,
      summary: `Edited purchase · ${farmer.name}, ${noteDate(input.date)}`,
      before: { ...purchase, farmer: purchase.farmer.name },
      after: { ...input, farmer: farmer.name, unit, rate },
      fields: PURCHASE_FIELDS,
    });
    return { ok: true as const, id };
  }, TX_OPTIONS);
}

export async function deletePurchase(db: Db, actor: Actor, id: string): Result {
  if (!assertLedgerWriter(actor.role)) return { ok: false, error: NO_PERMISSION };
  return db.$transaction(async (tx) => {
    await lockPurchase(tx, id);
    const purchase = await tx.purchase.findUnique({ where: { id }, include: { farmer: true } });
    if (!purchase) return { ok: false as const, error: 'Purchase not found.' };
    if (!canModifyEntry(actor, purchase)) {
      return { ok: false as const, error: 'You can only delete purchases you recorded.' };
    }
    const count = await tx.purchasePayment.count({ where: { purchaseId: id } });
    const problem = checkTradeDelete(count);
    if (problem) return { ok: false as const, error: problem };
    await recordChange(tx, actor, {
      action: 'buying.purchase.delete',
      entity: 'Purchase',
      entityId: id,
      parentId: id,
      summary: `Deleted purchase · ${purchase.farmer.name}, ${noteDate(purchase.date)}`,
      snapshot: snapshotOf({ ...purchase, farmer: purchase.farmer.name }, PURCHASE_FIELDS),
    });
    await tx.purchase.delete({ where: { id } });
    return { ok: true as const, id };
  }, TX_OPTIONS);
}

export async function recordPaymentMade(
  db: Db,
  actor: Actor,
  purchaseId: string,
  input: PaymentMadeInput,
): Result {
  if (!assertLedgerWriter(actor.role)) return { ok: false, error: NO_PERMISSION };
  const fromFarm = input.paidFrom === 'FARM_MONEY';
  return db.$transaction(async (tx) => {
    // Lock order: farm funds first, then the purchase row (same as sales).
    if (fromFarm) await lockFarmFunds(tx);
    await lockPurchase(tx, purchaseId);
    const purchase = await tx.purchase.findUnique({
      where: { id: purchaseId },
      include: { farmer: true },
    });
    if (!purchase) return { ok: false as const, error: 'Purchase not found.' };

    let partnerId = actor.id;
    if (!fromFarm) {
      const payer = input.paidById ? await tx.user.findUnique({ where: { id: input.paidById } }) : null;
      if (!payer || !assertLedgerWriter(payer.role)) {
        return { ok: false as const, error: 'That partner was not found.' };
      }
      partnerId = payer.id;
    }

    const paid = await paidFor(tx, purchaseId);
    if (exceedsBalance(input.amount, toNum(purchase.amount), paid)) {
      return {
        ok: false as const,
        error: `Only ${formatRupees(balanceLeft(toNum(purchase.amount), paid))} is left to pay on this purchase.`,
      };
    }

    if (fromFarm) {
      const { totalIncome, spent } = await getFarmFundsTotals(tx);
      const available = farmFundsAvailable(totalIncome, spent);
      if (exceedsPool(input.amount, available)) {
        return { ok: false as const, error: `Only ${formatRupees(available)} available in farm money.` };
      }
    }

    const entry = await tx.ledgerEntry.create({
      data: {
        type: 'EXPENDITURE',
        amount: input.amount,
        date: input.date,
        category: FARMER_PAYMENT_CATEGORY,
        source: fromFarm ? 'FARM_INCOME' : 'OWN_POCKET',
        partnerId,
        recordedById: actor.id,
        notes: farmerPaymentNote(purchase.farmer.name, purchase.date),
      },
    });
    const payment = await tx.purchasePayment.create({
      data: {
        purchaseId,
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

export async function deletePaymentMade(db: Db, actor: Actor, paymentId: string): Result {
  if (!assertLedgerWriter(actor.role)) return { ok: false, error: NO_PERMISSION };
  return db.$transaction(async (tx) => {
    // Removing spending can only raise farm money, so no farm-funds lock is needed.
    const peek = await tx.purchasePayment.findUnique({
      where: { id: paymentId },
      select: { purchaseId: true },
    });
    if (!peek) return { ok: false as const, error: 'Payment not found.' };
    await lockPurchase(tx, peek.purchaseId);
    const payment = await tx.purchasePayment.findUnique({
      where: { id: paymentId },
      include: { ledgerEntry: true, purchase: { include: { farmer: true } } },
    });
    if (!payment) return { ok: false as const, error: 'Payment not found.' };
    if (!canModifyEntry(actor, payment)) {
      return { ok: false as const, error: 'You can only change payments you recorded.' };
    }

    await recordChange(tx, actor, {
      action: 'buying.payment.delete',
      entity: 'PurchasePayment',
      entityId: paymentId,
      parentId: payment.purchaseId,
      summary: `Deleted payment · ${payment.purchase.farmer.name}, purchase on ${noteDate(payment.purchase.date)}`,
      snapshot: snapshotOf(payment, PAYMENT_FIELDS),
    });
    await tx.purchasePayment.delete({ where: { id: paymentId } });
    await tx.ledgerEntry.delete({ where: { id: payment.ledgerEntryId } });
    return { ok: true as const, id: paymentId };
  }, TX_OPTIONS);
}

export async function updatePaymentMade(db: Db, actor: Actor, paymentId: string, input: PaymentEditInput): Result {
  if (!assertLedgerWriter(actor.role)) return { ok: false, error: NO_PERMISSION };
  return db.$transaction(async (tx) => {
    const peek = await tx.purchasePayment.findUnique({
      where: { id: paymentId },
      select: { purchaseId: true, ledgerEntry: { select: { source: true } } },
    });
    if (!peek) return { ok: false as const, error: 'Payment not found.' };
    const fromFarm = peek.ledgerEntry.source === 'FARM_INCOME';
    // Lock order: farm funds first, then the purchase row (same as recording).
    if (fromFarm) await lockFarmFunds(tx);
    await lockPurchase(tx, peek.purchaseId);
    const payment = await tx.purchasePayment.findUnique({
      where: { id: paymentId },
      include: { purchase: { include: { farmer: true } } },
    });
    if (!payment) return { ok: false as const, error: 'Payment not found.' };
    if (!canModifyEntry(actor, payment)) {
      return { ok: false as const, error: 'You can only change payments you recorded.' };
    }

    const oldAmount = toNum(payment.amount);
    const tradeAmount = toNum(payment.purchase.amount);
    const paid = await paidFor(tx, payment.purchaseId);
    if (paymentEditExceeds(input.amount, oldAmount, tradeAmount, paid)) {
      return {
        ok: false as const,
        error: `Only ${formatRupees(balanceLeft(tradeAmount, paid - oldAmount))} is left to pay on this purchase.`,
      };
    }
    if (fromFarm && input.amount > oldAmount) {
      const { totalIncome, spent } = await getFarmFundsTotals(tx);
      const available = farmFundsAvailable(totalIncome, spent);
      if (exceedsPool(input.amount - oldAmount, available)) {
        return { ok: false as const, error: `Only ${formatRupees(available)} available in farm money.` };
      }
    }

    await tx.purchasePayment.update({
      where: { id: paymentId },
      data: { amount: input.amount, date: input.date, mode: input.mode, reference: input.reference, notes: input.notes },
    });
    await tx.ledgerEntry.update({
      where: { id: payment.ledgerEntryId },
      data: { amount: input.amount, date: input.date },
    });
    await recordEdit(tx, actor, {
      action: 'buying.payment.update',
      entity: 'PurchasePayment',
      entityId: paymentId,
      parentId: payment.purchaseId,
      summary: `Edited payment · ${payment.purchase.farmer.name}, purchase on ${noteDate(payment.purchase.date)}`,
      before: payment,
      after: input,
      fields: PAYMENT_FIELDS,
    });
    return { ok: true as const, id: paymentId };
  }, TX_OPTIONS);
}
