import Link from 'next/link';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { toNum, toPlainAmount } from '@/lib/serialize';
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
import { canModifyEntry } from '@/lib/ledger-auth';
import { categoryLabel } from '@/lib/ledger-labels';
import { formatDate } from '@/lib/format';
import { deleteLedgerEntry } from '@/actions/ledger';
import PageHeader from '@/components/ledger/PageHeader';
import StatStrip from '@/components/ledger/StatStrip';
import Money from '@/components/ledger/Money';
import DeleteButton from '@/components/ledger/DeleteButton';
import DeliveryForm from '@/components/ledger/sales/DeliveryForm';
import DeliveryList from '@/components/ledger/sales/DeliveryList';
import PartyFilter from '@/components/ledger/trade/PartyFilter';
import type { TradeItem } from '@/components/ledger/trade/TradeList';

const FILTERS: { key: string; label: string; state?: PayState }[] = [
  { key: 'all', label: 'All' },
  { key: 'delivered', label: 'Delivered', state: 'UNPAID' },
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

export default async function SalesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; client?: string }>;
}) {
  const { status = 'all', client } = await searchParams;
  const session = await auth();
  const user = { id: session!.user.id, role: (session!.user as { role: string }).role };
  const since = monthStart();
  const monthLabel = since.toLocaleString('en-IN', { month: 'short', timeZone: 'UTC' });

  const [rows, customers, otherIncome] = await Promise.all([
    prisma.delivery.findMany({
      include: { customer: { select: { companyName: true } }, payments: { select: { amount: true, date: true, mode: true } } },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    }),
    prisma.customer.findMany({
      where: { rate: { not: null }, priceUnit: { not: null } },
      select: { id: true, companyName: true, priceUnit: true, rate: true },
      orderBy: { companyName: 'asc' },
    }),
    prisma.ledgerEntry.findMany({
      where: { type: 'INCOME', deliveryPayment: null },
      orderBy: { date: 'desc' },
      include: { partner: { select: { name: true } } },
    }),
  ]);

  const deliveries = rows.map((r) => {
    const amount = toNum(r.amount);
    const paid = r.payments.reduce((s, p) => s + toNum(p.amount), 0);
    return {
      id: r.id,
      customerId: r.customerId,
      clientName: r.customer.companyName,
      date: r.date,
      product: r.product,
      acceptedQty: r.acceptedQty,
      unit: r.unit,
      amount,
      paid,
      lastPaid: latestPayment(r.payments),
    };
  });

  const owed = deliveries.reduce((s, d) => s + Math.max(0, d.amount - d.paid), 0);
  const deliveredThisMonth = deliveries.filter((d) => d.date >= since).reduce((s, d) => s + d.amount, 0);
  const receivedThisMonth = rows
    .flatMap((r) => r.payments)
    .filter((p) => p.date >= since)
    .reduce((s, p) => s + toNum(p.amount), 0);

  // One entry per client with deliveries, with what they still owe, for the picker and the client summary.
  const byClient = new Map<string, { id: string; name: string; delivered: number; received: number; owed: number }>();
  for (const d of deliveries) {
    const c = byClient.get(d.customerId) ?? { id: d.customerId, name: d.clientName, delivered: 0, received: 0, owed: 0 };
    c.delivered += d.amount;
    c.received += d.paid;
    c.owed += balanceLeft(d.amount, d.paid);
    byClient.set(d.customerId, c);
  }
  const clientOptions = [...byClient.values()]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => ({ id: c.id, label: c.owed > 0.005 ? `${c.name} · ${formatRupees(c.owed)} due` : `${c.name} · all paid` }));
  const picked = client ? byClient.get(client) : undefined;

  const filter = FILTERS.find((f) => f.key === status) ?? FILTERS[0];
  const shown = deliveries.filter(
    (d) =>
      (!filter.state || payState(d.amount, d.paid) === filter.state) && (!client || d.customerId === client),
  );
  const today = todayIST();
  const items: TradeItem[] = shown.map((d) => ({
    id: d.id,
    href: `/ledger/sales/${d.id}`,
    name: d.clientName,
    meta: `${formatDate(d.date)} · ${categoryLabel(d.product)} · ${qtyText(d.acceptedQty, d.unit)}`,
    date: d.date,
    details: `${categoryLabel(d.product)} · ${qtyText(d.acceptedQty, d.unit)}`,
    amount: d.amount,
    left: balanceLeft(d.amount, d.paid),
    state: payState(d.amount, d.paid),
    age: daysAgoText(d.date, today),
    paidText: d.lastPaid && `Paid ${formatDate(d.lastPaid.date)} · ${PAYMENT_MODE_LABELS[d.lastPaid.mode]}`,
  }));

  const clients = customers.map((c) => ({
    id: c.id,
    name: c.companyName,
    unit: c.priceUnit!,
    rate: toNum(c.rate),
  }));
  const other = otherIncome.map(toPlainAmount);
  const deleteAction = (id: string) => async () => {
    'use server';
    return deleteLedgerEntry(id);
  };

  const href = (key: string) => {
    const q = new URLSearchParams();
    if (key !== 'all') q.set('status', key);
    if (client) q.set('client', client);
    const s = q.toString();
    return s ? `/ledger/sales?${s}` : '/ledger/sales';
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sales"
        action={
          <div className="flex items-center gap-2">
            <Link
              href="/ledger/sales/clients"
              className="rounded-full border border-border/50 px-3.5 py-2 text-sm font-semibold text-primary hover:bg-muted/30 transition-colors sm:px-4 sm:py-2.5"
            >
              Clients
            </Link>
            <DeliveryForm clients={clients} />
          </div>
        }
      />

      {picked ? (
        <StatStrip
          stats={[
            {
              label: `${picked.name} owes us`,
              short: 'Owes us',
              value: picked.owed,
              tone: picked.owed > 0.005 ? 'outstanding' : 'neutral',
              href: '/ledger/sales/owed',
            },
            { label: 'Delivered', value: picked.delivered },
            { label: 'Received', value: picked.received, tone: 'positive' },
          ]}
        />
      ) : (
        <StatStrip
          stats={[
            {
              label: 'Clients owe us · all time',
              short: 'Owe us',
              value: owed,
              tone: owed > 0 ? 'outstanding' : 'neutral',
              href: '/ledger/sales/owed',
            },
            { label: 'Delivered this month', short: `Delivered · ${monthLabel}`, value: deliveredThisMonth },
            {
              label: 'Received this month',
              short: `Received · ${monthLabel}`,
              value: receivedThisMonth,
              tone: 'positive',
            },
          ]}
        />
      )}

      <DeliveryList
        items={items}
        picker={<PartyFilter basePath="/ledger/sales" param="client" allLabel="All clients" options={clientOptions} />}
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
              {deliveries.length === 0
                ? 'No deliveries yet. Tap "+ Delivery" to record the first one.'
                : 'No deliveries match this filter.'}
            </p>
          </div>
        }
      />

      {other.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-lg font-bold text-foreground">Other income</h2>
          <ul className="glass-card rounded-2xl divide-y divide-border/30">
            {other.map((e) => (
              <li key={e.id} className="flex gap-3 px-4 py-3.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="font-semibold text-foreground truncate">{categoryLabel(e.category)}</p>
                    <Money value={e.amount} sign className="font-bold text-green-600" />
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {formatDate(e.date)} · {e.partner.name}
                  </p>
                  {e.notes && <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{e.notes}</p>}
                </div>
                {canModifyEntry(user, e) && (
                  <div className="shrink-0 pt-0.5 text-right">
                    <DeleteButton label="entry" action={deleteAction(e.id)} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
