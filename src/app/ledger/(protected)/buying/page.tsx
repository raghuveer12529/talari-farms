import Link from 'next/link';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { toNum } from '@/lib/serialize';
import { formatDate } from '@/lib/format';
import {
  PAYMENT_MODE_LABELS,
  balanceLeft,
  daysAgoText,
  formatRupees,
  latestPayment,
  payState,
  qtyText,
  todayIST,
  type PayState,
} from '@/lib/trade';
import PageHeader from '@/components/ledger/PageHeader';
import StatStrip from '@/components/ledger/StatStrip';
import PurchaseForm from '@/components/ledger/buying/PurchaseForm';
import PurchaseList from '@/components/ledger/buying/PurchaseList';
import PartyFilter from '@/components/ledger/trade/PartyFilter';
import type { TradeItem } from '@/components/ledger/trade/TradeList';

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
  const session = await auth();
  const since = monthStart();
  const monthLabel = since.toLocaleString('en-IN', { month: 'short', timeZone: 'UTC' });

  const [rows, farmerRows, partners] = await Promise.all([
    prisma.purchase.findMany({
      include: { farmer: { select: { name: true } }, payments: { select: { amount: true, date: true, mode: true } } },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    }),
    prisma.farmer.findMany({ orderBy: { name: 'asc' } }),
    prisma.user.findMany({
      where: { role: { in: ['ADMIN', 'PARTNER'] } },
      select: { id: true, name: true },
      orderBy: { createdAt: 'asc' },
    }),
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
    lastPaid: latestPayment(r.payments),
  }));

  const owed = purchases.reduce((s, p) => s + Math.max(0, p.amount - p.paid), 0);
  const boughtThisMonth = purchases.filter((p) => p.date >= since).reduce((s, p) => s + p.amount, 0);
  const paidThisMonth = rows
    .flatMap((r) => r.payments)
    .filter((p) => p.date >= since)
    .reduce((s, p) => s + toNum(p.amount), 0);

  // One entry per farmer with purchases, with what we still owe them, for the picker and the farmer summary.
  const byFarmer = new Map<string, { id: string; name: string; bought: number; paid: number; owed: number }>();
  for (const p of purchases) {
    const f = byFarmer.get(p.farmerId) ?? { id: p.farmerId, name: p.farmerName, bought: 0, paid: 0, owed: 0 };
    f.bought += p.amount;
    f.paid += p.paid;
    f.owed += balanceLeft(p.amount, p.paid);
    byFarmer.set(p.farmerId, f);
  }
  const farmerOptions = [...byFarmer.values()]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((f) => ({ id: f.id, label: f.owed > 0.005 ? `${f.name} · ${formatRupees(f.owed)} to pay` : `${f.name} · all paid` }));
  const picked = farmer ? byFarmer.get(farmer) : undefined;

  const filter = FILTERS.find((f) => f.key === status) ?? FILTERS[0];
  const shown = purchases.filter(
    (p) => (!filter.state || payState(p.amount, p.paid) === filter.state) && (!farmer || p.farmerId === farmer),
  );

  const today = todayIST();
  const items: TradeItem[] = shown.map((p) => ({
    id: p.id,
    href: `/ledger/buying/${p.id}`,
    name: p.farmerName,
    meta: `${formatDate(p.date)} · ${qtyText(p.acceptedQty, p.unit)}`,
    date: p.date,
    details: qtyText(p.acceptedQty, p.unit),
    amount: p.amount,
    left: balanceLeft(p.amount, p.paid),
    state: payState(p.amount, p.paid),
    age: daysAgoText(p.date, today),
    paidText: p.lastPaid && `Paid ${formatDate(p.lastPaid.date)} · ${PAYMENT_MODE_LABELS[p.lastPaid.mode]}`,
  }));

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
      <PageHeader
        title="Buying"
        action={
          <div className="flex items-center gap-2">
            <Link
              href="/ledger/buying/farmers"
              className="rounded-full border border-border/50 px-3.5 py-2 text-sm font-semibold text-primary hover:bg-muted/30 transition-colors sm:px-4 sm:py-2.5"
            >
              Farmers
            </Link>
            <PurchaseForm farmers={farmers} />
          </div>
        }
      />

      {picked ? (
        <StatStrip
          stats={[
            {
              label: `We owe ${picked.name}`,
              short: 'We owe',
              value: picked.owed,
              tone: picked.owed > 0.005 ? 'outstanding' : 'neutral',
              href: '/ledger/buying/owed',
            },
            { label: 'Bought', value: picked.bought },
            { label: 'Paid', value: picked.paid, tone: 'positive' },
          ]}
        />
      ) : (
        <StatStrip
          stats={[
            {
              label: 'We owe farmers · all time',
              short: 'We owe',
              value: owed,
              tone: owed > 0 ? 'outstanding' : 'neutral',
              href: '/ledger/buying/owed',
            },
            { label: 'Bought this month', short: `Bought · ${monthLabel}`, value: boughtThisMonth },
            { label: 'Paid this month', short: `Paid · ${monthLabel}`, value: paidThisMonth, tone: 'positive' },
          ]}
        />
      )}

      <PurchaseList
        items={items}
        partners={partners}
        currentUserId={session!.user.id}
        picker={<PartyFilter basePath="/ledger/buying" param="farmer" allLabel="All farmers" options={farmerOptions} />}
        filters={
          <>
            {FILTERS.map((f) => (
              <Link
                key={f.key}
                href={href(f.key)}
                aria-current={f.key === filter.key ? 'true' : undefined}
                className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${
                  f.key === filter.key
                    ? 'bg-gradient-hero text-white shadow-soft'
                    : 'border border-border/50 text-muted-foreground hover:text-foreground'
                }`}
              >
                {f.label}
              </Link>
            ))}
          </>
        }
        empty={
          <div className="glass-card rounded-2xl p-12 text-center">
            <p className="text-muted-foreground text-sm">
              {purchases.length === 0
                ? 'No purchases yet. Tap "+ Purchase" to record the first one.'
                : 'No purchases match this filter.'}
            </p>
          </div>
        }
      />
    </div>
  );
}
