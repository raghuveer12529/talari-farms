import Link from 'next/link';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { toNum, toPlainAmount } from '@/lib/serialize';
import { payState, type PayState } from '@/lib/trade';
import { canDeleteEntry } from '@/lib/ledger-auth';
import { categoryLabel } from '@/lib/ledger-labels';
import { formatDate } from '@/lib/format';
import { deleteLedgerEntry } from '@/actions/ledger';
import PageHeader from '@/components/ledger/PageHeader';
import SummaryCard from '@/components/ledger/SummaryCard';
import Money from '@/components/ledger/Money';
import DeleteButton from '@/components/ledger/DeleteButton';
import DeliveryForm from '@/components/ledger/sales/DeliveryForm';
import DeliveryRow from '@/components/ledger/sales/DeliveryRow';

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

  const [rows, customers, otherIncome] = await Promise.all([
    prisma.delivery.findMany({
      include: { customer: { select: { companyName: true } }, payments: { select: { amount: true, date: true } } },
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
    };
  });

  const owed = deliveries.reduce((s, d) => s + Math.max(0, d.amount - d.paid), 0);
  const deliveredThisMonth = deliveries.filter((d) => d.date >= since).reduce((s, d) => s + d.amount, 0);
  const receivedThisMonth = rows
    .flatMap((r) => r.payments)
    .filter((p) => p.date >= since)
    .reduce((s, p) => s + toNum(p.amount), 0);

  const filter = FILTERS.find((f) => f.key === status) ?? FILTERS[0];
  const clientName = client ? deliveries.find((d) => d.customerId === client)?.clientName : undefined;
  const shown = deliveries.filter(
    (d) =>
      (!filter.state || payState(d.amount, d.paid) === filter.state) && (!client || d.customerId === client),
  );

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
      <PageHeader title="Sales" action={<DeliveryForm clients={clients} />} />

      <SummaryCard
        main={{ label: 'Clients owe us', value: owed, tone: owed > 0 ? 'negative' : 'neutral' }}
        others={[
          { label: 'Delivered this month', value: deliveredThisMonth },
          { label: 'Received this month', value: receivedThisMonth, tone: 'positive' },
        ]}
      />

      <div className="flex gap-3 text-sm font-semibold">
        <Link href="/ledger/sales/owed" className="text-primary hover:underline">Clients owe us</Link>
        <span aria-hidden className="text-border">·</span>
        <Link href="/ledger/sales/clients" className="text-primary hover:underline">Clients</Link>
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

      {client && (
        <p className="text-sm text-muted-foreground">
          Showing {clientName ?? 'one client'} only.{' '}
          <Link
            href={filter.key === 'all' ? '/ledger/sales' : `/ledger/sales?status=${filter.key}`}
            className="font-semibold text-primary hover:underline"
          >
            Show all clients
          </Link>
        </p>
      )}

      {shown.length === 0 ? (
        <div className="glass-card rounded-2xl p-12 text-center">
          <p className="text-muted-foreground text-sm">
            {deliveries.length === 0
              ? 'No deliveries yet. Tap "+ Delivery" to record the first one.'
              : 'No deliveries match this filter.'}
          </p>
        </div>
      ) : (
        <ul className="glass-card rounded-2xl divide-y divide-border/30 overflow-hidden">
          {shown.map((d) => (
            <DeliveryRow key={d.id} d={d} />
          ))}
        </ul>
      )}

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
                {canDeleteEntry(user, e) && (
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
