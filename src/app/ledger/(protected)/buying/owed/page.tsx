import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { toNum } from '@/lib/serialize';
import { formatDate } from '@/lib/format';
import PageHeader from '@/components/ledger/PageHeader';
import StatStrip from '@/components/ledger/StatStrip';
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
        <ul className="glass-card rounded-2xl divide-y divide-border/30 overflow-hidden">
          {farmers.map((f) => (
            <li key={f.id}>
              <Link
                href={`/ledger/buying?farmer=${f.id}`}
                className="flex items-center gap-3 px-4 py-3.5 hover:bg-muted/30 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="font-semibold text-foreground truncate">{f.name}</p>
                    {f.owed > 0.005 ? (
                      <Money value={f.owed} className="font-bold text-red-500" />
                    ) : (
                      <span className="text-sm font-semibold text-green-600">All paid</span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Bought <Money value={f.bought} /> · Paid <Money value={f.paid} />
                    {f.oldest && <> · Unpaid since {formatDate(f.oldest)}</>}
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
