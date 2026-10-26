import Link from 'next/link';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { toNum } from '@/lib/serialize';
import { payState, type PayState } from '@/lib/trade';
import PageHeader from '@/components/ledger/PageHeader';
import SummaryCard from '@/components/ledger/SummaryCard';
import PurchaseForm from '@/components/ledger/buying/PurchaseForm';
import PurchaseRow from '@/components/ledger/buying/PurchaseRow';

const FILTERS: { key: string; label: string; state?: PayState }[] = [
  { key: 'all', label: 'All' },
  { key: 'to-pay', label: 'To pay', state: 'UNPAID' },
  { key: 'part-paid', label: 'Part paid', state: 'PART_PAID' },
  { key: 'paid', label: 'Paid', state: 'PAID' },
];

/** First moment of the current month in India, as UTC (dates are stored at UTC midnight). */
function monthStart(): Date {
  const [y, m] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit' })
    .format(new Date())
    .split('-')
    .map(Number);
  return new Date(Date.UTC(y, m - 1, 1));
}

export default async function BuyingPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; farmer?: string }>;
}) {
  const { status = 'all', farmer } = await searchParams;
  await auth();
  const since = monthStart();

  const [rows, farmerRows] = await Promise.all([
    prisma.purchase.findMany({
      include: { farmer: { select: { name: true } }, payments: { select: { amount: true, date: true } } },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    }),
    prisma.farmer.findMany({ orderBy: { name: 'asc' } }),
  ]);

  const purchases = rows.map((r) => ({
    id: r.id,
    farmerId: r.farmerId,
    farmerName: r.farmer.name,
    date: r.date,
    acceptedQty: r.acceptedQty,
    unit: r.unit,
    amount: toNum(r.amount),
    paid: r.payments.reduce((s, p) => s + toNum(p.amount), 0),
  }));

  const owed = purchases.reduce((s, p) => s + Math.max(0, p.amount - p.paid), 0);
  const boughtThisMonth = purchases.filter((p) => p.date >= since).reduce((s, p) => s + p.amount, 0);
  const paidThisMonth = rows
    .flatMap((r) => r.payments)
    .filter((p) => p.date >= since)
    .reduce((s, p) => s + toNum(p.amount), 0);

  const filter = FILTERS.find((f) => f.key === status) ?? FILTERS[0];
  const farmerName = farmer ? purchases.find((p) => p.farmerId === farmer)?.farmerName : undefined;
  const shown = purchases.filter(
    (p) => (!filter.state || payState(p.amount, p.paid) === filter.state) && (!farmer || p.farmerId === farmer),
  );

  const farmers = farmerRows.map((f) => ({ id: f.id, name: f.name, unit: f.priceUnit, rate: toNum(f.rate) }));

  const href = (key: string) => {
    const q = new URLSearchParams();
    if (key !== 'all') q.set('status', key);
    if (farmer) q.set('farmer', farmer);
    const s = q.toString();
    return s ? `/ledger/buying?${s}` : '/ledger/buying';
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Buying" action={<PurchaseForm farmers={farmers} />} />

      <SummaryCard
        main={{ label: 'We owe farmers', value: owed, tone: owed > 0 ? 'negative' : 'neutral' }}
        others={[
          { label: 'Bought this month', value: boughtThisMonth },
          { label: 'Paid this month', value: paidThisMonth, tone: 'positive' },
        ]}
      />

      <div className="flex gap-3 text-sm font-semibold">
        <Link href="/ledger/buying/owed" className="text-primary hover:underline">We owe farmers</Link>
        <span aria-hidden className="text-border">·</span>
        <Link href="/ledger/buying/farmers" className="text-primary hover:underline">Farmers</Link>
      </div>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by status">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={href(f.key)}
            aria-current={f.key === filter.key ? 'true' : undefined}
            className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${
              f.key === filter.key
                ? 'bg-gradient-hero text-white shadow-soft'
                : 'border border-border/50 text-muted-foreground hover:text-foreground'
            }`}
          >
            {f.label}
          </Link>
        ))}
      </div>

      {farmer && (
        <p className="text-sm text-muted-foreground">
          Showing {farmerName ?? 'one farmer'} only.{' '}
          <Link
            href={filter.key === 'all' ? '/ledger/buying' : `/ledger/buying?status=${filter.key}`}
            className="font-semibold text-primary hover:underline"
          >
            Show all farmers
          </Link>
        </p>
      )}

      {shown.length === 0 ? (
        <div className="glass-card rounded-2xl p-12 text-center">
          <p className="text-muted-foreground text-sm">
            {purchases.length === 0
              ? 'No purchases yet. Tap "+ Purchase" to record the first one.'
              : 'No purchases match this filter.'}
          </p>
        </div>
      ) : (
        <ul className="glass-card rounded-2xl divide-y divide-border/30 overflow-hidden">
          {shown.map((p) => (
            <PurchaseRow key={p.id} p={p} />
          ))}
        </ul>
      )}
    </div>
  );
}
