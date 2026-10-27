import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { toNum } from '@/lib/serialize';
import { formatDate } from '@/lib/format';
import PageHeader from '@/components/ledger/PageHeader';
import StatStrip from '@/components/ledger/StatStrip';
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
        <ul className="glass-card rounded-2xl divide-y divide-border/30 overflow-hidden">
          {clients.map((c) => (
            <li key={c.id}>
              <Link
                href={`/ledger/sales?client=${c.id}`}
                className="flex items-center gap-3 px-4 py-3.5 hover:bg-muted/30 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="font-semibold text-foreground truncate">{c.name}</p>
                    {c.owed > 0.005 ? (
                      <Money value={c.owed} className="font-bold text-red-500" />
                    ) : (
                      <span className="text-sm font-semibold text-green-600">All paid</span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Delivered <Money value={c.delivered} /> · Received <Money value={c.received} />
                    {c.oldest && <> · Unpaid since {formatDate(c.oldest)}</>}
                  </p>
                </div>
                <ChevronRight size={16} className="shrink-0 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
