import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { toNum } from '@/lib/serialize';
import { PURCHASE_STATUS_LABELS, balanceLeft, formatRupees, payState, qtyText } from '@/lib/trade';
import { formatDate } from '@/lib/format';
import { deletePurchase, deletePaymentMade } from '@/actions/buying';
import PageHeader from '@/components/ledger/PageHeader';
import ChangeHistory from '@/components/ledger/ChangeHistory';
import { getItemHistory } from '@/lib/change-history';
import Money from '@/components/ledger/Money';
import DeleteButton from '@/components/ledger/DeleteButton';
import StatusChip from '@/components/ledger/sales/StatusChip';
import PurchaseForm from '@/components/ledger/buying/PurchaseForm';
import PaymentMadeForm from '@/components/ledger/buying/PaymentMadeForm';

const MODE_LABELS: Record<string, string> = {
  UPI: 'UPI',
  BANK_TRANSFER: 'Bank transfer',
  CASH: 'Cash',
  CHEQUE: 'Cheque',
};

const isoDay = (d: Date) => d.toISOString().split('T')[0];

export default async function PurchaseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  const userId = session!.user.id;
  const isAdmin = (session!.user as { role: string }).role === 'ADMIN';

  const [row, farmerRows, partners] = await Promise.all([
    prisma.purchase.findUnique({
      where: { id },
      include: {
        farmer: { select: { name: true } },
        recordedBy: { select: { name: true } },
        payments: {
          orderBy: { date: 'asc' },
          include: {
            recordedBy: { select: { name: true } },
            ledgerEntry: { select: { source: true, partnerId: true, partner: { select: { name: true } } } },
          },
        },
      },
    }),
    prisma.farmer.findMany({ orderBy: { name: 'asc' } }),
    prisma.user.findMany({
      where: { role: { in: ['ADMIN', 'PARTNER'] } },
      select: { id: true, name: true },
      orderBy: { createdAt: 'asc' },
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

  const farmers = farmerRows.map((f) => ({ id: f.id, name: f.name, unit: f.priceUnit, rate: toNum(f.rate) }));

  const removePurchase = async () => {
    'use server';
    const res = await deletePurchase(id);
    if (res.ok) redirect('/ledger/buying');
    return res;
  };
  const removePayment = (paymentId: string) => async () => {
    'use server';
    return deletePaymentMade(paymentId);
  };

  return (
    <div className="space-y-6">
      <PageHeader title={row.farmer.name} />
      <Link href="/ledger/buying" className="inline-block text-sm font-semibold text-primary hover:underline">
        ← Buying
      </Link>

      <div className="glass-card rounded-2xl p-5">
        <div className="flex items-center justify-between gap-3">
          <StatusChip state={state} labels={PURCHASE_STATUS_LABELS} />
          <p className="text-xs text-muted-foreground">{formatDate(row.date)}</p>
        </div>
        <Money value={amount} compact={false} className="block font-display text-3xl font-bold mt-3 text-foreground" />
        <div className="grid grid-cols-2 gap-4 mt-4 pt-4 border-t border-border/40">
          <div>
            <p className="text-xs font-semibold text-muted-foreground">Paid</p>
            <Money value={paid} className="font-display text-lg font-bold text-green-600" />
          </div>
          <div>
            <p className="text-xs font-semibold text-muted-foreground">Left to pay</p>
            <Money value={left} className={`font-display text-lg font-bold ${left > 0 ? 'text-red-500' : 'text-foreground'}`} />
          </div>
        </div>
        <dl className="mt-4 pt-4 border-t border-border/40 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          <dt className="text-muted-foreground">Accepted</dt>
          <dd className="font-semibold text-foreground">{qtyText(row.acceptedQty, row.unit)}</dd>
          {row.rejectedQty != null && (
            <>
              <dt className="text-muted-foreground">Rejected</dt>
              <dd className="font-semibold text-foreground">{qtyText(row.rejectedQty, row.unit)}</dd>
            </>
          )}
          <dt className="text-muted-foreground">Rate</dt>
          <dd className="font-semibold text-foreground">
            {formatRupees(toNum(row.rate))} / {row.unit === 'KG' ? 'kg' : 'piece'}
          </dd>
          <dt className="text-muted-foreground">Recorded by</dt>
          <dd className="font-semibold text-foreground">{row.recordedBy.name}</dd>
        </dl>
        {row.notes && <p className="text-sm text-muted-foreground mt-3 whitespace-pre-line">{row.notes}</p>}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {left > 0 && (
          <PaymentMadeForm purchaseId={row.id} balance={left} partners={partners} currentUserId={userId} />
        )}
        {canModify && (
          <PurchaseForm
            farmers={farmers}
            purchase={{
              id: row.id,
              farmerId: row.farmerId,
              date: isoDay(row.date),
              acceptedQty: row.acceptedQty,
              rejectedQty: row.rejectedQty,
              amount,
              notes: row.notes,
              unit: row.unit,
              rate: toNum(row.rate),
              locked: payments.length > 0,
            }}
          />
        )}
        {canModify && payments.length === 0 && <DeleteButton label="purchase" action={removePurchase} />}
      </div>

      <section className="space-y-3">
        <h2 className="font-display text-lg font-bold text-foreground">Payments made</h2>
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
                    <Money value={p.amount} className="font-bold text-red-500" />
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {formatDate(p.date)} ·{' '}
                    {p.ledgerEntry.source === 'OWN_POCKET'
                      ? `Paid by ${p.ledgerEntry.partner.name}`
                      : 'Farm money'}
                    {p.reference && <> · Ref {p.reference}</>}
                  </p>
                  {p.notes && <p className="text-xs text-muted-foreground mt-1">{p.notes}</p>}
                </div>
                {(isAdmin || p.recordedById === userId) && (
                  <div className="shrink-0 pt-0.5 flex flex-col items-end gap-1.5">
                    <PaymentMadeForm
                      purchaseId={row.id}
                      balance={left}
                      partners={partners}
                      currentUserId={userId}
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
