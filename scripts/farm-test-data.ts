/**
 * Fake data for trying the ledger tabs (DEV database only).
 *   npm run farm-test:seed            dry run: shows what would happen
 *   npm run farm-test:seed -- --yes   creates the data
 *   npm run farm-test:clear -- --yes  removes it again
 * Everything goes through the sales/buying services; nothing writes ledger rows directly.
 */
import { requireDevDatabase } from './dev-guard';
import { prisma } from '@/lib/prisma';
import * as sales from '@/lib/sales-service';
import * as buying from '@/lib/buying-service';
import type { Actor } from '@/lib/sales-service';
import { exceedsPool, farmFundsAvailable, getFarmFundsTotals } from '@/lib/ledger-pools';

const PREFIX = 'TEST – ';
const YES = process.argv.includes('--yes');

type Res = { ok: boolean; error?: string; id?: string };

class Stopped extends Error {}

function must(label: string, r: Res): string {
  if (!r.ok || !r.id) {
    console.error(`FAILED: ${label}: ${r.error ?? 'no id returned'}`);
    console.error('Stopped. Nothing further was done. Run farm-test:clear to remove what was created.');
    throw new Stopped();
  }
  console.log(`  ok  ${label}`);
  return r.id;
}

/** A date in the current (offset 0) or previous (offset -1) IST month, day clamped so it is never in the future. */
function istDate(monthOffset: 0 | -1, day: number): Date {
  const now = new Date(Date.now() + 5.5 * 3600 * 1000); // IST wall clock held in UTC fields
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  if (monthOffset === 0) {
    const d = Math.min(day, now.getUTCDate());
    return new Date(Date.UTC(y, m, d));
  }
  return new Date(Date.UTC(y, m - 1, day));
}

async function getActor(): Promise<Actor> {
  const admin = await prisma.user.findFirst({ where: { role: 'ADMIN' }, orderBy: { createdAt: 'asc' } });
  if (!admin) {
    console.error('No ADMIN user found.');
    process.exit(1);
  }
  return { id: admin.id, role: admin.role as string };
}

const CLIENTS = [
  { name: 'TEST – Mart HYD', priceUnit: 'KG' as const, rate: 250 },
  { name: 'TEST – Club BLR', priceUnit: 'PIECE' as const, rate: 120 },
  { name: 'TEST – Cafe BLR', priceUnit: 'KG' as const, rate: 600 },
];
const FARMERS = [
  { name: 'TEST – Farmer A', priceUnit: 'KG' as const, rate: 220 },
  { name: 'TEST – Farmer B', priceUnit: 'KG' as const, rate: 200 },
];
// qty x client rate = amount; paid is the amount received so far (payment dated same day).
const DELIVERIES = [
  { client: 0, qty: 100, month: -1 as const, day: 5, paid: 25000 }, // Paid
  { client: 0, qty: 80, month: 0 as const, day: 3, paid: 8000 }, // Part paid
  { client: 1, qty: 200, month: -1 as const, day: 12, paid: 24000 }, // Paid
  { client: 1, qty: 150, month: 0 as const, day: 8, paid: 0 }, // Delivered
  { client: 2, qty: 20, month: -1 as const, day: 20, paid: 5000 }, // Part paid
  { client: 2, qty: 15, month: 0 as const, day: 15, paid: 0 }, // Delivered
];
const PURCHASES = [
  { farmer: 0, qty: 150, month: -1 as const, day: 6, paid: 33000, from: 'FARM_MONEY' as const }, // Paid
  { farmer: 0, qty: 100, month: 0 as const, day: 4, paid: 10000, from: 'PARTNER' as const }, // Part paid
  { farmer: 1, qty: 120, month: -1 as const, day: 15, paid: 14000, from: 'FARM_MONEY' as const }, // Part paid
  { farmer: 1, qty: 90, month: 0 as const, day: 10, paid: 0, from: 'PARTNER' as const }, // To pay
];

async function testCounts() {
  const [customers, farmers] = await Promise.all([
    prisma.customer.count({ where: { companyName: { startsWith: PREFIX } } }),
    prisma.farmer.count({ where: { name: { startsWith: PREFIX } } }),
  ]);
  return { customers, farmers };
}

async function seed() {
  const { customers, farmers } = await testCounts();
  const income = DELIVERIES.reduce((s, d) => s + d.paid, 0);
  const farmSpend = PURCHASES.filter((p) => p.from === 'FARM_MONEY').reduce((s, p) => s + p.paid, 0);
  const partnerSpend = PURCHASES.filter((p) => p.from === 'PARTNER').reduce((s, p) => s + p.paid, 0);
  console.log(`Will create ${CLIENTS.length} clients, ${FARMERS.length} farmers, ${DELIVERIES.length} deliveries, ${PURCHASES.length} purchases.`);
  console.log(`Payments received: Rs ${income} (adds to farm money). Paid from farm money: Rs ${farmSpend}. Paid by the admin partner: Rs ${partnerSpend}.`);
  console.log(`Dates run through last month and this month (IST). All names start with "${PREFIX}".`);
  if (customers + farmers > 0) {
    console.error('Test data already present — run farm-test:clear first.');
    process.exit(1);
  }
  const { totalIncome, spent } = await getFarmFundsTotals(prisma);
  const availableNow = farmFundsAvailable(totalIncome, spent);
  const availableAfterIncome = farmFundsAvailable(totalIncome + income, spent);
  console.log(`Farm money check: Rs ${availableNow} now + Rs ${income} test income = Rs ${availableAfterIncome}; farm-money payments need Rs ${farmSpend}.`);
  if (exceedsPool(farmSpend, availableAfterIncome)) {
    console.error(`Refusing: not enough farm money for the test payments (short by Rs ${farmSpend - availableAfterIncome}). Nothing written.`);
    process.exit(1);
  }
  console.log('Farm money check: OK.');
  if (!YES) {
    console.log('Dry run: nothing written. Add --yes to run it.');
    return;
  }
  const actor = await getActor();

  const clientIds: string[] = [];
  for (const c of CLIENTS) clientIds.push(must(`client ${c.name}`, await sales.createClient(prisma, actor, { ...c, phone: null })));
  const farmerIds: string[] = [];
  for (const f of FARMERS) {
    farmerIds.push(must(`farmer ${f.name}`, await buying.createFarmer(prisma, actor, { ...f, phone: null, notes: null })));
  }

  const deliveryIds: string[] = [];
  for (const d of DELIVERIES) {
    const c = CLIENTS[d.client];
    deliveryIds.push(
      must(
        `delivery ${c.name} ${d.qty} ${c.priceUnit}`,
        await sales.createDelivery(prisma, actor, {
          customerId: clientIds[d.client],
          product: 'FRUIT_SALES',
          date: istDate(d.month, d.day),
          acceptedQty: d.qty,
          rejectedQty: null,
          amount: d.qty * c.rate,
          notes: 'TEST – sample delivery',
        }),
      ),
    );
  }
  const purchaseIds: string[] = [];
  for (const p of PURCHASES) {
    const f = FARMERS[p.farmer];
    purchaseIds.push(
      must(
        `purchase ${f.name} ${p.qty} KG`,
        await buying.createPurchase(prisma, actor, {
          farmerId: farmerIds[p.farmer],
          date: istDate(p.month, p.day),
          acceptedQty: p.qty,
          rejectedQty: null,
          amount: p.qty * f.rate,
          notes: 'TEST – sample purchase',
        }),
      ),
    );
  }

  // Money in first, so farm money exists before any farm-money payment.
  for (const [i, d] of DELIVERIES.entries()) {
    if (d.paid <= 0) continue;
    must(
      `payment received Rs ${d.paid} from ${CLIENTS[d.client].name}`,
      await sales.recordPaymentReceived(prisma, actor, deliveryIds[i], {
        amount: d.paid, date: istDate(d.month, d.day), mode: 'UPI', reference: 'TEST-UPI', notes: 'TEST payment',
      }),
    );
  }
  for (const [i, p] of PURCHASES.entries()) {
    if (p.paid <= 0) continue;
    must(
      `payment made Rs ${p.paid} to ${FARMERS[p.farmer].name} (${p.from})`,
      await buying.recordPaymentMade(prisma, actor, purchaseIds[i], {
        amount: p.paid,
        date: istDate(p.month, p.day),
        mode: p.from === 'FARM_MONEY' ? 'BANK_TRANSFER' : 'CASH',
        reference: 'TEST-REF',
        notes: 'TEST payment',
        paidFrom: p.from,
        paidById: p.from === 'PARTNER' ? actor.id : null,
      }),
    );
  }
  console.log('Seed complete.');
}

async function clear() {
  const [customers, farmers] = await Promise.all([
    prisma.customer.findMany({ where: { companyName: { startsWith: PREFIX } }, select: { id: true, companyName: true } }),
    prisma.farmer.findMany({ where: { name: { startsWith: PREFIX } }, select: { id: true, name: true } }),
  ]);
  const deliveries = await prisma.delivery.findMany({
    where: { customerId: { in: customers.map((c) => c.id) } },
    select: { id: true, payments: { select: { id: true, amount: true } } },
  });
  const purchases = await prisma.purchase.findMany({
    where: { farmerId: { in: farmers.map((f) => f.id) } },
    select: { id: true, payments: { select: { id: true, amount: true } } },
  });
  const recv = deliveries.flatMap((d) => d.payments);
  const made = purchases.flatMap((p) => p.payments);
  console.log(
    `Will delete ${made.length} payments made, ${recv.length} payments received, ${purchases.length} purchases, ${deliveries.length} deliveries, ${farmers.length} farmers, ${customers.length} clients (names starting "${PREFIX}").`,
  );

  // Preflight: would removing the test income overdraw farm money once the test spending is gone too?
  if (recv.length > 0) {
    const madeEntries = await prisma.ledgerEntry.findMany({
      where: { purchasePayment: { is: { id: { in: made.map((m) => m.id) } } }, source: 'FARM_INCOME' },
      select: { amount: true },
    });
    const { totalIncome, spent } = await getFarmFundsTotals(prisma);
    const afterIncome = totalIncome - recv.reduce((a, p) => a + Number(p.amount), 0);
    const afterSpent = spent - madeEntries.reduce((a, e) => a + Number(e.amount), 0);
    console.log(`Farm money check after clear: income Rs ${afterIncome}, spent Rs ${afterSpent}.`);
    if (exceedsPool(afterSpent, afterIncome)) {
      const blockers = await prisma.ledgerEntry.findMany({
        where: { type: 'EXPENDITURE', source: 'FARM_INCOME', OR: [{ purchasePayment: { is: null } }, { purchasePayment: { is: { id: { notIn: made.map((m) => m.id) } } } }] },
        orderBy: { date: 'asc' },
      });
      console.error('Refusing: clearing would leave farm money overdrawn. These farm-money expenses block it:');
      for (const e of blockers) console.error(`  ${e.date.toISOString().slice(0, 10)}  Rs ${e.amount}  ${e.category}  ${e.notes ?? ''}`);
      console.error('Nothing deleted.');
      process.exit(1);
    }
    console.log('Farm money check after clear: OK.');
  }
  if (!YES) {
    console.log('Dry run: nothing deleted. Add --yes to run it.');
    return;
  }
  const actor = await getActor();

  // Payments made first: removing spending only raises farm money.
  for (const p of made) must(`delete payment made Rs ${p.amount}`, await buying.deletePaymentMade(prisma, actor, p.id));
  for (const p of recv) {
    const r = await sales.deletePaymentReceived(prisma, actor, p.id);
    if (!r.ok) {
      console.error(`Refused: ${r.error}`);
      const first = await prisma.deliveryPayment.findFirst({
        where: { id: { in: recv.map((x) => x.id) } }, orderBy: { createdAt: 'asc' }, select: { createdAt: true },
      });
      const later = await prisma.ledgerEntry.findMany({
        where: {
          type: 'EXPENDITURE',
          source: 'FARM_INCOME',
          ...(first ? { createdAt: { gt: first.createdAt } } : {}),
          purchasePayment: { is: null },
        },
        orderBy: { date: 'asc' },
      });
      console.error('Farm-money expenses recorded after the test data (remove or reduce these first):');
      for (const e of later) console.error(`  ${e.date.toISOString().slice(0, 10)}  Rs ${e.amount}  ${e.category}  ${e.notes ?? ''}`);
      if (later.length === 0) console.error('  (none found)');
      console.error('Stopped before deleting anything else.');
      process.exit(1);
    }
    console.log('  ok  delete payment received Rs ' + p.amount);
  }
  for (const p of purchases) must('delete purchase', await buying.deletePurchase(prisma, actor, p.id));
  for (const d of deliveries) must('delete delivery', await sales.deleteDelivery(prisma, actor, d.id));
  for (const f of farmers) must(`delete farmer ${f.name}`, await buying.deleteFarmer(prisma, actor, f.id));
  // No client-delete service exists. Only test clients with nothing attached are removed directly.
  for (const c of customers) {
    if (!c.companyName.startsWith(PREFIX)) continue;
    const [dl, inv, pay] = await Promise.all([
      prisma.delivery.count({ where: { customerId: c.id } }),
      prisma.invoice.count({ where: { customerId: c.id } }),
      prisma.payment.count({ where: { customerId: c.id } }),
    ]);
    if (dl + inv + pay > 0) {
      console.error(`Not deleting ${c.companyName}: it still has ${dl} deliveries, ${inv} invoices, ${pay} payments.`);
      process.exit(1);
    }
    await prisma.customer.delete({ where: { id: c.id } });
    console.log(`  ok  delete client ${c.companyName}`);
  }
  console.log('Clear complete.');
}

async function main() {
  requireDevDatabase();
  const cmd = process.argv[2];
  if (cmd === 'seed') await seed();
  else if (cmd === 'clear') await clear();
  else {
    console.error('Usage: tsx scripts/farm-test-data.ts <seed|clear> [--yes]');
    process.exit(1);
  }
}

main()
  .catch((e) => { if (!(e instanceof Stopped)) console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
