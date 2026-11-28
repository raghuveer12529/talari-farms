'use client';

import { useRef, useState, useTransition } from 'react';
import type { LedgerResult } from '@/lib/ledger-auth';
import { todayLocal } from '@/lib/format';
import { PAYMENT_MODE_LABELS, formatRupees, type PaymentModeKey } from '@/lib/trade';

export const CONFIRM_FIELD =
  'h-9 rounded-lg border border-border/60 bg-background px-2.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30';

/** Inline confirm for paying off the whole balance: date (today) + mode (UPI), plus any extra fields. */
export default function MarkPaidBox({
  amount,
  onSubmit,
  onCancel,
  children,
}: {
  amount: number;
  onSubmit: (p: { date: Date; mode: PaymentModeKey }) => Promise<LedgerResult>;
  onCancel: () => void;
  children?: React.ReactNode;
}) {
  const [date, setDate] = useState(todayLocal);
  const [mode, setMode] = useState<PaymentModeKey>('UPI');
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();
  const busy = useRef(false);

  function confirm() {
    if (busy.current) return;
    busy.current = true;
    setError('');
    startTransition(async () => {
      try {
        const result = await onSubmit({ date: new Date(date), mode });
        if (!result.ok) setError(result.error);
      } finally {
        busy.current = false;
      }
    });
  }

  return (
    <div className="space-y-2 px-4 py-3">
      <div className="flex gap-2">
        <input
          type="date"
          aria-label="Payment date"
          required
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className={`${CONFIRM_FIELD} min-w-0 flex-1`}
        />
        <select
          aria-label="Payment mode"
          value={mode}
          onChange={(e) => setMode(e.target.value as PaymentModeKey)}
          className={CONFIRM_FIELD}
        >
          {Object.entries(PAYMENT_MODE_LABELS).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </select>
      </div>
      {children}
      {error && <p role="alert" className="text-xs text-red-600 font-semibold">{error}</p>}
      <div className="flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          disabled={pending}
          className="text-xs font-semibold text-muted-foreground hover:text-foreground"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={confirm}
          disabled={pending || !date}
          className="rounded-lg bg-green-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-green-800 disabled:opacity-60"
        >
          {pending ? 'Saving…' : `Confirm ${formatRupees(amount)}`}
        </button>
      </div>
    </div>
  );
}
