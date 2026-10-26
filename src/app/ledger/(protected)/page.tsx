import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { toNum } from '@/lib/serialize';
import { farmFundsAvailable, getFarmFundsTotals } from '@/lib/ledger-pools';
import HomeClient from './HomeClient';

export default async function LedgerHome() {
  const session = await auth();

  const [deliveries, purchases, expenses, otherIncome, partners, funds] = await Promise.all([
    prisma.delivery.findMany({
      select: { amount: true, date: true, recordedById: true, payments: { select: { amount: true } } },
    }),
    prisma.purchase.findMany({
      select: { amount: true, date: true, recordedById: true, payments: { select: { amount: true } } },
    }),
    // Farmer payments are EXPENDITURE entries too; they belong to Buying, not "other expenses".
    prisma.ledgerEntry.findMany({
      where: { type: 'EXPENDITURE', purchasePayment: null },
      select: { amount: true, category: true, date: true, partnerId: true },
    }),
    prisma.ledgerEntry.findMany({
      where: { type: 'INCOME', deliveryPayment: null },
      select: { amount: true, date: true, partnerId: true },
    }),
    prisma.user.findMany({
      where: { role: { in: ['ADMIN', 'PARTNER'] } },
      select: { id: true, name: true },
      orderBy: { createdAt: 'asc' },
    }),
    getFarmFundsTotals(prisma),
  ]);

  const trade = (rows: typeof deliveries) =>
    rows.map((r) => ({
      amount: toNum(r.amount),
      paid: r.payments.reduce((s, p) => s + toNum(p.amount), 0),
      date: r.date,
      recordedById: r.recordedById,
    }));

  return (
    <HomeClient
      input={{
        deliveries: trade(deliveries),
        purchases: trade(purchases),
        expenses: expenses.map((e) => ({ ...e, amount: toNum(e.amount) })),
        otherIncome: otherIncome.map((e) => ({ ...e, amount: toNum(e.amount) })),
        farmMoneyInHand: farmFundsAvailable(funds.totalIncome, funds.spent),
      }}
      partners={partners}
      currentUserId={session!.user.id}
    />
  );
}
