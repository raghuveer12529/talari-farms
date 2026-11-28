'use client';

import { useRef, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Pencil, Plus } from 'lucide-react';
import { createPurchase, updatePurchase } from '@/actions/buying';
import { ADD_BUTTON, INPUT, PRIMARY_BUTTON, Sheet } from '@/components/ledger/Sheet';
import { todayLocal } from '@/lib/format';
import { formatRupees, lineAmount } from '@/lib/trade';

export interface PurchaseFormFarmer {
  id: string;
  name: string;
  unit: 'KG' | 'PIECE';
  rate: number;
}

export interface PurchaseFormValues {
  id: string;
  farmerId: string;
  /** yyyy-mm-dd */
  date: string;
  acceptedQty: number;
  rejectedQty: number | null;
  amount: number;
  notes: string | null;
  unit: 'KG' | 'PIECE';
  rate: number;
  /** Payments exist: farmer and date can't change. */
  locked: boolean;
}

const unitWord = (u: 'KG' | 'PIECE') => (u === 'KG' ? 'kg' : 'piece');

export default function PurchaseForm({
  farmers,
  purchase,
}: {
  farmers: PurchaseFormFarmer[];
  purchase?: PurchaseFormValues;
}) {
  const editing = !!purchase;
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();
  const busy = useRef(false);

  const [farmerId, setFarmerId] = useState(purchase?.farmerId ?? '');
  const [date, setDate] = useState(purchase?.date ?? '');
  const [qty, setQty] = useState(purchase ? String(purchase.acceptedQty) : '');
  const [amountOverride, setAmountOverride] = useState<string | null>(null);

  const picked = farmers.find((f) => f.id === farmerId);
  // Editing keeps the rate the purchase was made at while the farmer is unchanged.
  const price =
    purchase && purchase.farmerId === farmerId
      ? { rate: purchase.rate, unit: purchase.unit }
      : picked
        ? { rate: picked.rate, unit: picked.unit }
        : null;

  const qtyNum = Number(qty);
  const computed = price && qtyNum > 0 ? lineAmount(qtyNum, price.rate) : null;
  const amountText = amountOverride ?? (computed !== null ? String(computed) : '');
  const amountNum = Number(amountText);
  const differs = computed !== null && amountText !== '' && Math.abs(amountNum - computed) > 0.005;

  function openSheet() {
    setFarmerId(purchase?.farmerId ?? '');
    setDate(purchase?.date ?? todayLocal());
    setQty(purchase ? String(purchase.acceptedQty) : '');
    setAmountOverride(
      purchase && Math.abs(purchase.amount - lineAmount(purchase.acceptedQty, purchase.rate)) > 0.005
        ? String(purchase.amount)
        : null,
    );
    setError('');
    setOpen(true);
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setError('');
    const f = new FormData(e.currentTarget);
    const rejected = String(f.get('rejectedQty') ?? '').trim();
    const input = {
      farmerId,
      date: new Date(date),
      acceptedQty: qtyNum,
      rejectedQty: rejected === '' ? null : Number(rejected),
      amount: amountNum,
      notes: String(f.get('notes') ?? ''),
    };
    startTransition(async () => {
      try {
        const result = purchase ? await updatePurchase(purchase.id, input) : await createPurchase(input);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        toast.success(purchase ? 'Purchase updated' : 'Purchase saved');
        setOpen(false);
      } finally {
        busy.current = false;
      }
    });
  }

  const lockedFields = !!purchase?.locked;

  return (
    <>
      {editing ? (
        <button
          type="button"
          onClick={openSheet}
          className="flex items-center gap-1.5 rounded-full border border-border/50 px-4 py-2 text-sm font-semibold text-foreground hover:bg-muted transition-colors"
        >
          <Pencil size={14} /> Edit
        </button>
      ) : (
        <button type="button" onClick={openSheet} className={ADD_BUTTON}>
          <Plus size={16} /> Purchase
        </button>
      )}

      {open && (
        <Sheet title={editing ? 'Edit purchase' : 'Purchase'} onClose={() => setOpen(false)}>
          {farmers.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No farmers yet. An admin can add one under Farmers.
            </p>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {lockedFields && (
                <p className="rounded-xl bg-muted px-4 py-3 text-xs text-muted-foreground">
                  This purchase has payments, so its farmer and date are locked. Remove the payments to change them.
                </p>
              )}
              <div className="space-y-1.5">
                <label htmlFor="pu-farmer" className="text-sm font-bold text-foreground">Farmer *</label>
                <select
                  id="pu-farmer"
                  required
                  disabled={lockedFields}
                  value={farmerId}
                  onChange={(e) => {
                    setFarmerId(e.target.value);
                    setAmountOverride(null);
                  }}
                  className={INPUT}
                >
                  <option value="" disabled>Select farmer…</option>
                  {farmers.map((f) => (
                    <option key={f.id} value={f.id}>{f.name}</option>
                  ))}
                </select>
                {price && (
                  <p className="text-xs font-semibold text-primary">
                    {formatRupees(price.rate)} / {unitWord(price.unit)}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="pu-date" className="text-sm font-bold text-foreground">Date *</label>
                <input
                  id="pu-date"
                  type="date"
                  required
                  disabled={lockedFields}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className={INPUT}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="pu-qty" className="text-sm font-bold text-foreground">
                    Accepted{price ? ` (${unitWord(price.unit)})` : ''} *
                  </label>
                  <input
                    id="pu-qty"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    required
                    value={qty}
                    onChange={(e) => setQty(e.target.value)}
                    placeholder="0"
                    className={INPUT}
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="pu-rej" className="text-sm font-bold text-foreground">Rejected</label>
                  <input
                    id="pu-rej"
                    name="rejectedQty"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    defaultValue={purchase?.rejectedQty ?? ''}
                    placeholder="0"
                    className={INPUT}
                  />
                  <p className="text-[11px] text-muted-foreground">Not charged — kept for your records.</p>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="pu-amount" className="text-sm font-bold text-foreground">Amount (₹) *</label>
                <input
                  id="pu-amount"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0.01"
                  required
                  value={amountText}
                  onChange={(e) => setAmountOverride(e.target.value)}
                  placeholder="0.00"
                  className={INPUT}
                />
                {computed !== null && (
                  <p className="text-[11px] text-muted-foreground">
                    {differs ? (
                      <>
                        Qty × rate is {formatRupees(computed)}.{' '}
                        <button type="button" onClick={() => setAmountOverride(null)} className="font-semibold text-primary underline">
                          Use it
                        </button>
                      </>
                    ) : (
                      'Qty × rate'
                    )}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="pu-notes" className="text-sm font-bold text-foreground">
                  Notes {differs ? '*' : <span className="text-muted-foreground font-normal">(optional)</span>}
                </label>
                <textarea
                  id="pu-notes"
                  name="notes"
                  required={differs}
                  rows={2}
                  defaultValue={purchase?.notes ?? ''}
                  placeholder={differs ? 'Why is the amount different?' : 'Additional notes…'}
                  className={`${INPUT} resize-none`}
                />
              </div>

              {error && <p role="alert" className="text-sm text-red-600 font-semibold">{error}</p>}
              <button type="submit" disabled={pending} className={PRIMARY_BUTTON}>
                {pending ? 'Saving…' : editing ? 'Save changes' : 'Save purchase'}
              </button>
            </form>
          )}
        </Sheet>
      )}
    </>
  );
}
