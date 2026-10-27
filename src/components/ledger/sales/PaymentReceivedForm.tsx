'use client';

import { useRef, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Pencil, Plus } from 'lucide-react';
import { recordPaymentReceived, updatePaymentReceived } from '@/actions/sales';
import { paymentEditMax, type PaymentModeKey } from '@/lib/trade';
import { todayLocal } from '@/lib/format';
import { ADD_BUTTON, INPUT, PRIMARY_BUTTON, Sheet } from '@/components/ledger/Sheet';

const MODES = [
  ['UPI', 'UPI'],
  ['BANK_TRANSFER', 'Bank transfer'],
  ['CASH', 'Cash'],
  ['CHEQUE', 'Cheque'],
] as const;

export interface EditablePayment {
  id: string;
  amount: number;
  date: string;
  mode: PaymentModeKey;
  reference: string | null;
  notes: string | null;
}

export default function PaymentReceivedForm({
  deliveryId,
  balance,
  payment,
}: {
  deliveryId: string;
  balance: number;
  /** When set, the form edits this payment instead of recording a new one. */
  payment?: EditablePayment;
}) {
  const max = payment ? paymentEditMax(balance, payment.amount) : balance;
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();
  const busy = useRef(false);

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
          ? await updatePaymentReceived(payment.id, input)
          : await recordPaymentReceived(deliveryId, input);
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
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
        >
          <Pencil size={12} /> Edit
        </button>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className={ADD_BUTTON}>
          <Plus size={16} /> Record payment
        </button>
      )}
      {open && (
        <Sheet title={payment ? 'Edit payment' : 'Payment received'} onClose={() => setOpen(false)}>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="pr-amount" className="text-sm font-bold text-foreground">Amount (₹) *</label>
              <input
                id="pr-amount"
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
              <label htmlFor="pr-date" className="text-sm font-bold text-foreground">Date *</label>
              <input
                id="pr-date"
                name="date"
                type="date"
                required
                defaultValue={payment?.date ?? todayLocal()}
                className={INPUT}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="pr-mode" className="text-sm font-bold text-foreground">Mode *</label>
              <select id="pr-mode" name="mode" defaultValue={payment?.mode ?? 'UPI'} className={INPUT}>
                {MODES.map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="pr-ref" className="text-sm font-bold text-foreground">
                Reference <span className="text-muted-foreground font-normal">(optional)</span>
              </label>
              <input
                id="pr-ref"
                name="reference"
                placeholder="UPI or cheque number"
                defaultValue={payment?.reference ?? ''}
                className={INPUT}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="pr-notes" className="text-sm font-bold text-foreground">
                Notes <span className="text-muted-foreground font-normal">(optional)</span>
              </label>
              <textarea
                id="pr-notes"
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
