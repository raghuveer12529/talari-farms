import { requireDevDatabase } from './dev-guard';
import { prisma } from '@/lib/prisma';
import * as svc from '@/lib/buying-service';

let n = 0;
function ok(cond: boolean, label: string, extra?: unknown) {
  if (!cond) {
    console.log('FAIL:', label, extra ?? '');
    throw new Error('assertion failed: ' + label);
  }
  console.log(`ok ${++n}: ${label}`);
}

async function main() {
  requireDevDatabase();
  const admin = await prisma.user.findFirst({ where: { role: 'ADMIN' }, orderBy: { createdAt: 'asc' } });
  if (!admin) throw new Error('no admin');
  const actor = { id: admin.id, role: admin.role as string };
  const date = new Date('2026-10-01');
  const pay = (amount: number, paidFrom: 'FARM_MONEY' | 'PARTNER' = 'PARTNER') => ({
    amount, date, mode: 'UPI' as const, reference: null, notes: null,
    paidFrom, paidById: paidFrom === 'PARTNER' ? admin.id : null,
  });
  let farmerId: string | undefined;
  let purchaseId: string | undefined;
  let purchase2Id: string | undefined;
  try {
    const f = await svc.createFarmer(prisma, actor, { name: 'TEST – smoke farmer', phone: null, notes: null, priceUnit: 'KG', rate: 220 });
    ok(f.ok === true && !!f.id, 'createFarmer');
    farmerId = f.id!;
    const dup = await svc.createFarmer(prisma, actor, { name: 'TEST – smoke farmer', phone: null, notes: null, priceUnit: 'KG', rate: 220 });
    ok(!dup.ok, 'duplicate farmer refused');
    const np = await svc.createFarmer(prisma, { id: admin.id, role: 'USER' }, { name: 'TEST – smoke x', phone: null, notes: null, priceUnit: 'KG', rate: 1 });
    ok(!np.ok, 'non-admin cannot create farmer');

    const p = await svc.createPurchase(prisma, actor, { farmerId, date, acceptedQty: 10, rejectedQty: null, amount: 2200, notes: 'TEST – smoke purchase' });
    ok(p.ok === true && !!p.id, 'createPurchase');
    purchaseId = p.id!;
    const row = await prisma.purchase.findUnique({ where: { id: purchaseId } });
    ok(row?.unit === 'KG' && Number(row.rate) === 220, 'purchase copied farmer unit and rate');

    const r1 = await svc.recordPaymentMade(prisma, actor, purchaseId, pay(200));
    ok(r1.ok === true, 'pay Rs 200 from PARTNER', r1);
    const pp = await prisma.purchasePayment.findUnique({ where: { id: r1.id! }, include: { ledgerEntry: true } });
    const le = pp!.ledgerEntry;
    ok(le.type === 'EXPENDITURE' && le.source === 'OWN_POCKET' && le.category === 'FARMER_PAYMENT' && le.partnerId === admin.id && Number(le.amount) === 200,
      'one EXPENDITURE OWN_POCKET FARMER_PAYMENT entry linked');
    ok((await prisma.ledgerEntry.count({ where: { id: le.id } })) === 1, 'exactly one ledger entry for payment');

    const over = await svc.recordPaymentMade(prisma, actor, purchaseId, pay(2001));
    ok(!over.ok && over.error === 'Only ₹2,000 is left to pay on this purchase.', 'Rs 2001 refused ', over);
    const over2 = await svc.recordPaymentMade(prisma, actor, purchaseId, pay(2000.01));
    ok(!over2.ok, 'Rs 2000.01 refused', over2);

    const farm = await svc.recordPaymentMade(prisma, actor, purchaseId, pay(100, 'FARM_MONEY'));
    ok(!farm.ok && farm.error === 'Only ₹0 available in farm money.', 'FARM_MONEY larger than available refused', farm);

    const badPartner = await svc.recordPaymentMade(prisma, actor, purchaseId, { ...pay(10), paidById: 'nonexistent' });
    ok(!badPartner.ok && badPartner.error === 'That partner was not found.', 'unknown partner refused', badPartner);

    const delP = await svc.deletePurchase(prisma, actor, purchaseId);
    ok(!delP.ok, 'purchase with payments cannot be deleted', delP);
    const delF = await svc.deleteFarmer(prisma, actor, farmerId);
    ok(!delF.ok && delF.error === "This farmer has purchases, so they can't be deleted.", 'farmer with purchases cannot be deleted', delF);

    // concurrency: two simultaneous full payments on a fresh purchase
    const p2 = await svc.createPurchase(prisma, actor, { farmerId, date, acceptedQty: 10, rejectedQty: null, amount: 2200, notes: 'TEST – smoke purchase 2' });
    purchase2Id = p2.id!;
    const results = await Promise.all([
      svc.recordPaymentMade(prisma, actor, purchase2Id, pay(2200)),
      svc.recordPaymentMade(prisma, actor, purchase2Id, pay(2200)),
    ]);
    console.log('   concurrent results:', JSON.stringify(results));
    ok(results.filter((r) => r.ok).length === 1, 'two concurrent full payments: exactly one succeeds');
    ok((await prisma.purchasePayment.count({ where: { purchaseId: purchase2Id } })) === 1, 'exactly one payment row after race');

    const d = await svc.deletePaymentMade(prisma, actor, r1.id!);
    ok(d.ok === true, 'deletePaymentMade', d);
    ok((await prisma.ledgerEntry.count({ where: { id: le.id } })) === 0, 'ledger entry removed with payment');
    ok((await prisma.purchasePayment.count({ where: { id: r1.id! } })) === 0, 'payment row removed');
  } finally {
    // FK order: payments, ledger entries, purchases, farmer
    const pids = [purchaseId, purchase2Id].filter(Boolean) as string[];
    const pays = await prisma.purchasePayment.findMany({ where: { purchaseId: { in: pids } } });
    await prisma.purchasePayment.deleteMany({ where: { id: { in: pays.map((x) => x.id) } } });
    await prisma.ledgerEntry.deleteMany({ where: { id: { in: pays.map((x) => x.ledgerEntryId) } } });
    await prisma.purchase.deleteMany({ where: { id: { in: pids } } });
    if (farmerId) await prisma.farmer.deleteMany({ where: { id: farmerId } });
  }
  const left = {
    farmers: await prisma.farmer.count({ where: { name: { startsWith: 'TEST – smoke' } } }),
    purchases: await prisma.purchase.count({ where: { notes: { startsWith: 'TEST – smoke' } } }),
    entries: await prisma.ledgerEntry.count({ where: { notes: { startsWith: 'Paid TEST – smoke' } } }),
  };
  ok(left.farmers === 0 && left.purchases === 0 && left.entries === 0, 'nothing remains', left);
  console.log('smoke ok');
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
