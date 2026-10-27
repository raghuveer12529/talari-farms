'use client';

import { useRef, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Pencil, Plus } from 'lucide-react';
import { recordPaymentMade, updatePaymentMade } from '@/actions/buying';
import type { EditablePayment } from '@/components/ledger/sales/PaymentReceivedForm';
import { ADD_BUTTON, INPUT, PRIMARY_BUTTON, Reveal, Sheet } from '@/components/ledger/Sheet';
import { todayLocal } from '@/lib/format';
import { paymentEditMax } from '@/lib/trade';

const MODES = [
  ['UPI', 'UPI'],
  ['BANK_TRANSFER', 'Bank transfer'],
  ['CASH', 'Cash'],
  ['CHEQUE', 'Cheque'],
] as const;

export default function PaymentMadeForm({
  purchaseId,
  balance,
  partners,
  currentUserId,
  payment,
}: {
  purchaseId: string;
  balance: number;
  partners: { id: string; name: string }[];
  currentUserId: string;
  /** When set, the form edits this payment; who paid and from where can't change. */
  payment?: EditablePayment;
}) {
  const max = payment ? paymentEditMax(balance, payment.amount) : balance;
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [paidFrom, setPaidFrom] = useState<'FARM_MONEY' | 'PARTNER'>('FARM_MONEY');
  const [paidById, setPaidById] = useState(currentUserId);
  const [pending, startTransition] = useTransition();
  const busy = useRef(false);

  function openSheet() {
    setPaidFrom('FARM_MONEY');
    setPaidById(currentUserId);
    setError('');
    setOpen(true);
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setError('');
    const f = new FormData(e.currentTarget);
    startTransition(async () => {
      try {
        const input = {
          amount: Number(f.get('amount')),
          date: new Date(String(f.get('date'))),
          mode: String(f.get('mode')) as (typeof MODES)[number][0],
          reference: String(f.get('reference') ?? ''),
          notes: String(f.get('notes') ?? ''),
        };
        const result = payment
          ? await updatePaymentMade(payment.id, input)
          : await recordPaymentMade(purchaseId, {
              ...input,
              paidFrom,
              paidById: paidFrom === 'PARTNER' ? paidById : null,
            });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        toast.success(payment ? 'Payment updated' : 'Payment recorded');
        setOpen(false);
      } finally {
        busy.current = false;
      }
    });
  }

  return (
    <>
      {payment ? (
        <button
          type="button"
          onClick={openSheet}
          className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
        >
          <Pencil size={12} /> Edit
        </button>
      ) : (
        <button type="button" onClick={openSheet} className={ADD_BUTTON}>
          <Plus size={16} /> Record payment
        </button>
      )}
      {open && (
        <Sheet title={payment ? 'Edit payment' : 'Payment made'} onClose={() => setOpen(false)}>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="pm-amount" className="text-sm font-bold text-foreground">Amount (₹) *</label>
              <input
                id="pm-amount"
                name="amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                max={max}
                required
                defaultValue={payment?.amount ?? balance}
                className={INPUT}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="pm-date" className="text-sm font-bold text-foreground">Date *</label>
              <input id="pm-date" name="date" type="date" required defaultValue={payment?.date ?? todayLocal()} className={INPUT} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="pm-mode" className="text-sm font-bold text-foreground">Mode *</label>
              <select id="pm-mode" name="mode" defaultValue={payment?.mode ?? 'UPI'} className={INPUT}>
                {MODES.map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </select>
            </div>
            {!payment && (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="pm-from" className="text-sm font-bold text-foreground">Paid from *</label>
                  <select
                    id="pm-from"
                    value={paidFrom}
                    onChange={(e) => setPaidFrom(e.target.value as 'FARM_MONEY' | 'PARTNER')}
                    className={INPUT}
                  >
                    <option value="FARM_MONEY">Farm money</option>
                    <option value="PARTNER">Paid by partner</option>
                  </select>
                </div>
                <Reveal show={paidFrom === 'PARTNER'}>
                  <div className="space-y-1.5">
                    <label htmlFor="pm-by" className="text-sm font-bold text-foreground">Paid by *</label>
                    <select id="pm-by" value={paidById} onChange={(e) => setPaidById(e.target.value)} className={INPUT}>
                      {partners.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </div>
                </Reveal>
              </>
            )}
            <div className="space-y-1.5">
              <label htmlFor="pm-ref" className="text-sm font-bold text-foreground">
                Reference <span className="text-muted-foreground font-normal">(optional)</span>
              </label>
              <input
                id="pm-ref"
                name="reference"
                placeholder="UPI or cheque number"
                defaultValue={payment?.reference ?? ''}
                className={INPUT}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="pm-notes" className="text-sm font-bold text-foreground">
                Notes <span className="text-muted-foreground font-normal">(optional)</span>
              </label>
              <textarea
                id="pm-notes"
                name="notes"
                rows={2}
                defaultValue={payment?.notes ?? ''}
                className={`${INPUT} resize-none`}
              />
            </div>
            {error && <p role="alert" className="text-sm text-red-600 font-semibold">{error}</p>}
            <button type="submit" disabled={pending} className={PRIMARY_BUTTON}>
              {pending ? 'Saving…' : 'Save payment'}
            </button>
          </form>
        </Sheet>
      )}
    </>
  );
}
