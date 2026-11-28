import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { toNum } from '@/lib/serialize';
import { formatDate } from '@/lib/format';
import PageHeader from '@/components/ledger/PageHeader';
import StatStrip from '@/components/ledger/StatStrip';
import ItemCard, { CardFooter, CardGrid } from '@/components/ledger/ItemCard';
import Money from '@/components/ledger/Money';

export default async function WeOweFarmersPage() {
  const rows = await prisma.purchase.findMany({
    include: { farmer: { select: { name: true } }, payments: { select: { amount: true } } },
  });

  const byFarmer = new Map<
    string,
    { id: string; name: string; bought: number; paid: number; owed: number; oldest: Date | null }
  >();
  for (const r of rows) {
    const amount = toNum(r.amount);
    const paid = r.payments.reduce((s, p) => s + toNum(p.amount), 0);
    const left = Math.max(0, amount - paid);
    const f = byFarmer.get(r.farmerId) ?? {
      id: r.farmerId,
      name: r.farmer.name,
      bought: 0,
      paid: 0,
      owed: 0,
      oldest: null,
    };
    f.bought += amount;
    f.paid += paid;
    f.owed += left;
    if (left > 0.005 && (!f.oldest || r.date < f.oldest)) f.oldest = r.date;
    byFarmer.set(r.farmerId, f);
  }
  const farmers = [...byFarmer.values()].sort((a, b) => b.owed - a.owed || a.name.localeCompare(b.name));
  const totalOwed = farmers.reduce((s, f) => s + f.owed, 0);

  return (
    <div className="space-y-6">
      <PageHeader title="We owe farmers" />
      <Link href="/ledger/buying" className="inline-block text-sm font-semibold text-primary hover:underline">
        ← Buying
      </Link>

      <StatStrip
        stats={[
          { label: 'We owe farmers', short: 'We owe', value: totalOwed, tone: totalOwed > 0 ? 'outstanding' : 'neutral' },
          { label: 'Bought', value: farmers.reduce((s, f) => s + f.bought, 0) },
          { label: 'Paid', value: farmers.reduce((s, f) => s + f.paid, 0), tone: 'positive' },
        ]}
      />

      {farmers.length === 0 ? (
        <div className="glass-card rounded-2xl p-12 text-center">
          <p className="text-muted-foreground text-sm">No purchases yet.</p>
        </div>
      ) : (
        <CardGrid>
          {farmers.map((f) => {
            const owes = f.owed > 0.005;
            const href = `/ledger/buying?farmer=${f.id}`;
            return (
              <ItemCard
                key={f.id}
                tile={{ initials: f.name }}
                title={f.name}
                details={[
                  <>
                    Bought <Money value={f.bought} />
                  </>,
                  <>
                    Paid <Money value={f.paid} className="font-semibold text-green-600" />
                  </>,
                ]}
                amount={f.owed}
                pill={owes ? { label: 'To pay', tone: 'outstanding' } : { label: 'All paid', tone: 'paid' }}
                href={href}
                footer={
                  <CardFooter>
                    <span className="text-muted-foreground">
                      {f.oldest ? `Unpaid since ${formatDate(f.oldest)}` : 'Nothing pending'}
                    </span>
                    <Link href={href} className="font-bold text-primary hover:underline">
                      View ›
                    </Link>
                  </CardFooter>
                }
              />
            );
          })}
        </CardGrid>
      )}
    </div>
  );
}
