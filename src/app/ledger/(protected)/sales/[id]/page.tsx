import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { toNum } from '@/lib/serialize';
import { balanceLeft, formatRupees, payState, qtyText } from '@/lib/trade';
import { categoryLabel } from '@/lib/ledger-labels';
import { formatDate } from '@/lib/format';
import { deleteDelivery, deletePaymentReceived } from '@/actions/sales';
import PageHeader from '@/components/ledger/PageHeader';
import ChangeHistory from '@/components/ledger/ChangeHistory';
import { getItemHistory } from '@/lib/change-history';
import Money from '@/components/ledger/Money';
import DeleteButton from '@/components/ledger/DeleteButton';
import StatusChip from '@/components/ledger/sales/StatusChip';
import DeliveryForm from '@/components/ledger/sales/DeliveryForm';
import PaymentReceivedForm from '@/components/ledger/sales/PaymentReceivedForm';

const MODE_LABELS: Record<string, string> = {
  UPI: 'UPI',
  BANK_TRANSFER: 'Bank transfer',
  CASH: 'Cash',
  CHEQUE: 'Cheque',
};

const isoDay = (d: Date) => d.toISOString().split('T')[0];

export default async function DeliveryDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  const userId = session!.user.id;
  const isAdmin = (session!.user as { role: string }).role === 'ADMIN';

  const [row, customers] = await Promise.all([
    prisma.delivery.findUnique({
      where: { id },
      include: {
        customer: { select: { companyName: true } },
        recordedBy: { select: { name: true } },
        payments: { orderBy: { date: 'asc' }, include: { recordedBy: { select: { name: true } } } },
      },
    }),
    prisma.customer.findMany({
      where: { rate: { not: null }, priceUnit: { not: null } },
      select: { id: true, companyName: true, priceUnit: true, rate: true },
      orderBy: { companyName: 'asc' },
    }),
  ]);
  if (!row) notFound();
  const history = await getItemHistory(row.id);

  const amount = toNum(row.amount);
  const payments = row.payments.map((p) => ({ ...p, amount: toNum(p.amount) }));
  const paid = payments.reduce((s, p) => s + p.amount, 0);
  const left = balanceLeft(amount, paid);
  const state = payState(amount, paid);
  const canModify = isAdmin || row.recordedById === userId;

  const clients = customers.map((c) => ({
    id: c.id,
    name: c.companyName,
    unit: c.priceUnit!,
    rate: toNum(c.rate),
  }));

  const removeDelivery = async () => {
    'use server';
    const res = await deleteDelivery(id);
    if (res.ok) redirect('/ledger/sales');
    return res;
  };
  const removePayment = (paymentId: string) => async () => {
    'use server';
    return deletePaymentReceived(paymentId);
  };

  return (
    <div className="space-y-6">
      <PageHeader title={row.customer.companyName} />
      <Link href="/ledger/sales" className="inline-block text-sm font-semibold text-primary hover:underline">
        ← Sales
      </Link>

      <div className="glass-card rounded-2xl p-5">
        <div className="flex items-center justify-between gap-3">
          <StatusChip state={state} />
          <p className="text-xs text-muted-foreground">{formatDate(row.date)}</p>
        </div>
        <Money value={amount} compact={false} className="block font-display text-3xl font-bold mt-3 text-foreground" />
        <div className="grid grid-cols-2 gap-4 mt-4 pt-4 border-t border-border/40">
          <div>
            <p className="text-xs font-semibold text-muted-foreground">Received</p>
            <Money value={paid} className="font-display text-lg font-bold text-green-600" />
          </div>
          <div>
            <p className="text-xs font-semibold text-muted-foreground">Left to pay</p>
            <Money value={left} className={`font-display text-lg font-bold ${left > 0 ? 'text-red-500' : 'text-foreground'}`} />
          </div>
        </div>
        <dl className="mt-4 pt-4 border-t border-border/40 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          <dt className="text-muted-foreground">Product</dt>
          <dd className="font-semibold text-foreground">{categoryLabel(row.product)}</dd>
          <dt className="text-muted-foreground">Accepted</dt>
          <dd className="font-semibold text-foreground">{qtyText(row.acceptedQty, row.unit)}</dd>
          {row.rejectedQty != null && (
            <>
              <dt className="text-muted-foreground">Rejected</dt>
              <dd className="font-semibold text-foreground">{qtyText(row.rejectedQty, row.unit)}</dd>
            </>
          )}
          {row.rate != null && row.unit && (
            <>
              <dt className="text-muted-foreground">Rate</dt>
              <dd className="font-semibold text-foreground">
                {formatRupees(toNum(row.rate))} / {row.unit === 'KG' ? 'kg' : 'piece'}
              </dd>
            </>
          )}
          <dt className="text-muted-foreground">Recorded by</dt>
          <dd className="font-semibold text-foreground">{row.recordedBy.name}</dd>
        </dl>
        {row.notes && <p className="text-sm text-muted-foreground mt-3 whitespace-pre-line">{row.notes}</p>}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {left > 0 && <PaymentReceivedForm deliveryId={row.id} balance={left} />}
        {canModify && (
          <DeliveryForm
            clients={clients}
            delivery={{
              id: row.id,
              customerId: row.customerId,
              date: isoDay(row.date),
              product: row.product,
              acceptedQty: row.acceptedQty,
              rejectedQty: row.rejectedQty,
              amount,
              notes: row.notes,
              unit: row.unit,
              rate: row.rate == null ? null : toNum(row.rate),
              locked: payments.length > 0,
            }}
          />
        )}
        {canModify && payments.length === 0 && <DeleteButton label="delivery" action={removeDelivery} />}
      </div>

      <section className="space-y-3">
        <h2 className="font-display text-lg font-bold text-foreground">Payments received</h2>
        {payments.length === 0 ? (
          <div className="glass-card rounded-2xl p-8 text-center">
            <p className="text-muted-foreground text-sm">No payments yet.</p>
          </div>
        ) : (
          <ul className="glass-card rounded-2xl divide-y divide-border/30">
            {payments.map((p) => (
              <li key={p.id} className="flex gap-3 px-4 py-3.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="font-semibold text-foreground">{MODE_LABELS[p.mode] ?? p.mode}</p>
                    <Money value={p.amount} sign className="font-bold text-green-600" />
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {formatDate(p.date)} · {p.recordedBy.name}
                    {p.reference && <> · Ref {p.reference}</>}
                  </p>
                  {p.notes && <p className="text-xs text-muted-foreground mt-1">{p.notes}</p>}
                </div>
                {(isAdmin || p.recordedById === userId) && (
                  <div className="shrink-0 pt-0.5 flex flex-col items-end gap-1.5">
                    <PaymentReceivedForm
                      deliveryId={row.id}
                      balance={left}
                      payment={{
                        id: p.id,
                        amount: p.amount,
                        date: isoDay(p.date),
                        mode: p.mode,
                        reference: p.reference,
                        notes: p.notes,
                      }}
                    />
                    <DeleteButton label="payment" action={removePayment(p.id)} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <ChangeHistory rows={history} recorded={{ by: row.recordedBy.name, at: row.createdAt }} />
    </div>
  );
}
