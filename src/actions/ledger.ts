'use server';

import { revalidatePath } from 'next/cache';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { logAudit } from '@/lib/audit';
import { ledgerEntryEditSchema, ledgerEntrySchema } from '@/lib/ledger-schemas';
import { assertLedgerWriter, canModifyEntry, type LedgerResult, firstError } from '@/lib/ledger-auth';
import {
  getFarmFundsTotals,
  farmFundsAvailable,
  exceedsPool,
  incomeDeletionOverdraws,
  lockFarmFunds,
  TX_OPTIONS,
} from '@/lib/ledger-pools';
import { toNum } from '@/lib/serialize';
import { ENTRY_FIELDS, snapshotOf } from '@/lib/change-log';
import { recordChange, recordEdit } from '@/lib/change-record';
import { categoryLabel } from '@/lib/ledger-labels';
import { noteDate } from '@/lib/trade';

function formatRupees(n: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(n);
}

function revalidateLedger() {
  revalidatePath('/ledger');
  revalidatePath('/ledger/expenses');
  revalidatePath('/ledger/sales');
  revalidatePath('/ledger/partners');
}

export async function createLedgerEntry(formData: FormData): Promise<LedgerResult> {
  const session = await auth();
  if (!session?.user?.id) return { ok: false, error: 'Unauthorized' };
  if (!assertLedgerWriter(session.user.role)) {
    return { ok: false, error: 'You do not have permission to add ledger entries.' };
  }

  const parsed = ledgerEntrySchema.safeParse({
    type: formData.get('type'),
    amount: formData.get('amount'),
    category: formData.get('category'),
    date: formData.get('date'),
    source: formData.get('source') || null,
    notes: formData.get('notes'),
    paidById: formData.get('paidById'),
  });
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const d = parsed.data;

  // Spending from farm funds cannot overdraw what the farm has earned. The pool
  // is read inside the transaction that writes, so two concurrent entries
  // cannot both pass the check.
  const me = session.user.id;

  const created = await prisma.$transaction(async (tx) => {
    if (d.source === 'FARM_INCOME') await lockFarmFunds(tx);
    // Recording on another partner's behalf: the entry is credited to them,
    // not to whoever is typing. Verify they are actually a ledger partner so a
    // crafted request cannot attribute money to an arbitrary user.
    let partnerId = me;
    if (d.paidById && d.paidById !== me) {
      const payer = await tx.user.findUnique({ where: { id: d.paidById } });
      if (!payer || !assertLedgerWriter(payer.role)) {
        return { ok: false as const, error: 'That partner was not found.' };
      }
      partnerId = payer.id;
    }

    if (d.source === 'FARM_INCOME') {
      const { totalIncome, spent } = await getFarmFundsTotals(tx);
      const available = farmFundsAvailable(totalIncome, spent);
      if (exceedsPool(d.amount, available)) {
        return {
          ok: false as const,
          error: `Only ${formatRupees(available)} available in farm money.`,
        };
      }
    }

    const entry = await tx.ledgerEntry.create({
      data: {
        type: d.type,
        amount: d.amount,
        category: d.category,
        date: d.date,
        source: d.source,
        notes: d.notes,
        partnerId,
        recordedById: me,
      },
      include: { partner: true },
    });
    return { ok: true as const, entry };
  }, TX_OPTIONS);

  if (!created.ok) return created;
  const entry = created.entry;

  await logAudit({
    action: 'ledger.entry.create',
    entity: 'LedgerEntry',
    entityId: entry.id,
    summary:
      entry.partnerId === me
        ? `Expenditure ₹${d.amount} — ${d.category}`
        : `Expenditure ₹${d.amount} — ${d.category}, recorded on behalf of ${entry.partner.name}`,
  });
  revalidateLedger();
  return { ok: true };
}

export async function deleteLedgerEntry(id: string): Promise<LedgerResult> {
  const session = await auth();
  if (!session?.user?.id) throw new Error('Unauthorized');

  const entry = await prisma.ledgerEntry.findUnique({ where: { id }, include: { partner: { select: { name: true } } } });
  if (!entry) throw new Error('Entry not found');

  const actor = { id: session.user.id, role: session.user.role as string, name: session.user.name ?? undefined };
  if (!canModifyEntry(actor, entry)) {
    return { ok: false, error: 'You can only change entries you recorded.' };
  }

  const linked = await prisma.ledgerEntry.findUnique({
    where: { id },
    select: { deliveryPayment: { select: { id: true } }, purchasePayment: { select: { id: true } } },
  });
  if (linked?.deliveryPayment || linked?.purchasePayment) {
    return { ok: false, error: 'This came from a payment — remove it from the delivery or purchase instead.' };
  }

  // Removing income that has already been spent from would leave the farm-funds
  // pool overdrawn, so refuse rather than let it go negative. The check and the
  // delete share one locked transaction so a concurrent spend cannot slip between.
  const outcome = await prisma.$transaction(async (tx) => {
    if (entry.type === 'INCOME') {
      await lockFarmFunds(tx);
      const { totalIncome, spent } = await getFarmFundsTotals(tx);
      if (incomeDeletionOverdraws(totalIncome, spent, toNum(entry.amount))) {
        return {
          ok: false as const,
          error:
            'Cannot delete this income — farm money has already been spent against it. Remove those expenditures first.',
        };
      }
    }
    await recordChange(tx, actor, {
      action: 'ledger.entry.delete',
      entity: 'LedgerEntry',
      entityId: id,
      parentId: null,
      summary: `Deleted ${entry.type === 'INCOME' ? 'income' : 'expense'} · ${categoryLabel(entry.category)}, ${noteDate(entry.date)}`,
      snapshot: snapshotOf({ ...entry, paidBy: entry.partner.name }, ENTRY_FIELDS),
    });
    await tx.ledgerEntry.delete({ where: { id } });
    return { ok: true as const };
  }, TX_OPTIONS);
  if (!outcome.ok) return outcome;

  revalidateLedger();
  return { ok: true };
}

export async function updateLedgerEntry(id: string, formData: FormData): Promise<LedgerResult> {
  const session = await auth();
  if (!session?.user?.id) return { ok: false, error: 'Unauthorized' };
  if (!assertLedgerWriter(session.user.role)) {
    return { ok: false, error: 'You do not have permission to change ledger entries.' };
  }
  const actor = { id: session.user.id, role: session.user.role as string, name: session.user.name ?? undefined };
  const raw = {
    type: formData.get('type'),
    amount: formData.get('amount'),
    category: formData.get('category'),
    date: formData.get('date'),
    source: formData.get('source') || null,
    notes: formData.get('notes'),
    paidById: formData.get('paidById'),
  };

  const outcome = await prisma.$transaction(async (tx) => {
    // Lock farm money before reading the entry, so its old amount and the pool
    // totals are read together and a concurrent edit can't make either stale.
    await lockFarmFunds(tx);
    const entry = await tx.ledgerEntry.findUnique({
      where: { id },
      include: {
        partner: { select: { name: true } },
        deliveryPayment: { select: { id: true } },
        purchasePayment: { select: { id: true } },
      },
    });
    if (!entry) return { ok: false as const, error: 'Entry not found.' };
    if (entry.deliveryPayment || entry.purchasePayment) {
      return { ok: false as const, error: 'This came from a payment — change it from the delivery or purchase instead.' };
    }
    if (!canModifyEntry(actor, entry)) return { ok: false as const, error: 'You can only change entries you recorded.' };
    const parsed = ledgerEntryEditSchema(entry.category).safeParse(raw);
    if (!parsed.success) return { ok: false as const, error: firstError(parsed.error) };
    const d = parsed.data;
    if (entry.type !== d.type) return { ok: false as const, error: "An entry's type can't be changed." };

    const oldFromFarm = entry.source === 'FARM_INCOME';
    const newFromFarm = d.source === 'FARM_INCOME';

    // Same attribution rule as create: on someone's behalf only for a real ledger partner.
    let partnerId = entry.partnerId;
    let partnerName = entry.partner.name;
    if (d.paidById && d.paidById !== entry.partnerId) {
      const payer = await tx.user.findUnique({ where: { id: d.paidById } });
      if (!payer || !assertLedgerWriter(payer.role)) return { ok: false as const, error: 'That partner was not found.' };
      partnerId = payer.id;
      partnerName = payer.name;
    } else if (!d.paidById && entry.recordedById && entry.partnerId !== entry.recordedById) {
      // Switched away from "paid by another partner": the money is the recorder's own again.
      const recorder = await tx.user.findUnique({ where: { id: entry.recordedById } });
      if (recorder) {
        partnerId = recorder.id;
        partnerName = recorder.name;
      }
    }

    if (newFromFarm) {
      const { totalIncome, spent } = await getFarmFundsTotals(tx);
      // This entry's current farm spending is freed up by the edit.
      const available = farmFundsAvailable(totalIncome, spent - (oldFromFarm ? toNum(entry.amount) : 0));
      if (exceedsPool(d.amount, available)) {
        return { ok: false as const, error: `Only ${formatRupees(available)} available in farm money.` };
      }
    }

    await tx.ledgerEntry.update({
      where: { id },
      data: { amount: d.amount, category: d.category, date: d.date, source: d.source, notes: d.notes, partnerId },
    });
    await recordEdit(tx, actor, {
      action: 'ledger.entry.update',
      entity: 'LedgerEntry',
      entityId: id,
      parentId: null,
      summary: `Edited expense · ${categoryLabel(d.category)}, ${noteDate(d.date)}`,
      before: { ...entry, paidBy: entry.partner.name },
      after: { ...d, paidBy: partnerName },
      fields: ENTRY_FIELDS,
    });
    return { ok: true as const };
  }, TX_OPTIONS);
  if (!outcome.ok) return outcome;

  revalidateLedger();
  return { ok: true };
}
