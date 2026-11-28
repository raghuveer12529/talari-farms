import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { toNum } from '@/lib/serialize';
import { formatDate } from '@/lib/format';
import PageHeader from '@/components/ledger/PageHeader';
import StatStrip from '@/components/ledger/StatStrip';
import ItemCard, { CardFooter, CardGrid } from '@/components/ledger/ItemCard';
import Money from '@/components/ledger/Money';

export default async function ClientsOwePage() {
  const rows = await prisma.delivery.findMany({
    include: { customer: { select: { companyName: true } }, payments: { select: { amount: true } } },
  });

  const byClient = new Map<
    string,
    { id: string; name: string; delivered: number; received: number; owed: number; oldest: Date | null }
  >();
  for (const r of rows) {
    const amount = toNum(r.amount);
    const paid = r.payments.reduce((s, p) => s + toNum(p.amount), 0);
    const left = Math.max(0, amount - paid);
    const c = byClient.get(r.customerId) ?? {
      id: r.customerId,
      name: r.customer.companyName,
      delivered: 0,
      received: 0,
      owed: 0,
      oldest: null,
    };
    c.delivered += amount;
    c.received += paid;
    c.owed += left;
    if (left > 0.005 && (!c.oldest || r.date < c.oldest)) c.oldest = r.date;
    byClient.set(r.customerId, c);
  }
  const clients = [...byClient.values()].sort((a, b) => b.owed - a.owed || a.name.localeCompare(b.name));
  const totalOwed = clients.reduce((s, c) => s + c.owed, 0);

  return (
    <div className="space-y-6">
      <PageHeader title="Clients owe us" />
      <Link href="/ledger/sales" className="inline-block text-sm font-semibold text-primary hover:underline">
        ← Sales
      </Link>

      <StatStrip
        stats={[
          { label: 'Clients owe us', short: 'Owe us', value: totalOwed, tone: totalOwed > 0 ? 'outstanding' : 'neutral' },
          { label: 'Delivered', value: clients.reduce((s, c) => s + c.delivered, 0) },
          { label: 'Received', value: clients.reduce((s, c) => s + c.received, 0), tone: 'positive' },
        ]}
      />

      {clients.length === 0 ? (
        <div className="glass-card rounded-2xl p-12 text-center">
          <p className="text-muted-foreground text-sm">No deliveries yet.</p>
        </div>
      ) : (
        <CardGrid>
          {clients.map((c) => {
            const owes = c.owed > 0.005;
            const href = `/ledger/sales?client=${c.id}`;
            return (
              <ItemCard
                key={c.id}
                tile={{ initials: c.name }}
                title={c.name}
                details={[
                  <>
                    Delivered <Money value={c.delivered} />
                  </>,
                  <>
                    Received <Money value={c.received} className="font-semibold text-green-600" />
                  </>,
                ]}
                amount={c.owed}
                pill={owes ? { label: 'Owes', tone: 'outstanding' } : { label: 'All paid', tone: 'paid' }}
                href={href}
                footer={
                  <CardFooter>
                    <span className="text-muted-foreground">
                      {c.oldest ? `Unpaid since ${formatDate(c.oldest)}` : 'Nothing pending'}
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
