'use client';

import { useRef, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Pencil, Plus } from 'lucide-react';
import { createDelivery, updateDelivery } from '@/actions/sales';
import { ADD_BUTTON, INPUT, PRIMARY_BUTTON, Sheet } from '@/components/ledger/Sheet';
import { SALE_PRODUCTS } from '@/lib/ledger-schemas';
import { categoryLabel } from '@/lib/ledger-labels';
import { formatRupees, lineAmount } from '@/lib/trade';
import { todayLocal } from '@/lib/format';

export interface DeliveryFormClient {
  id: string;
  name: string;
  unit: 'KG' | 'PIECE';
  rate: number;
}

export interface DeliveryFormValues {
  id: string;
  customerId: string;
  /** yyyy-mm-dd */
  date: string;
  product: string;
  acceptedQty: number;
  rejectedQty: number | null;
  amount: number;
  notes: string | null;
  unit: 'KG' | 'PIECE' | null;
  rate: number | null;
  /** Payments exist: client, product and date can't change. */
  locked: boolean;
}

const unitWord = (u: 'KG' | 'PIECE') => (u === 'KG' ? 'kg' : 'piece');

export default function DeliveryForm({
  clients,
  delivery,
}: {
  clients: DeliveryFormClient[];
  delivery?: DeliveryFormValues;
}) {
  const editing = !!delivery;
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();
  const busy = useRef(false);

  const [customerId, setCustomerId] = useState(delivery?.customerId ?? '');
  const [product, setProduct] = useState(delivery?.product ?? 'FRUIT_SALES');
  const [date, setDate] = useState(delivery?.date ?? '');
  const [qty, setQty] = useState(delivery ? String(delivery.acceptedQty) : '');
  const [amountOverride, setAmountOverride] = useState<string | null>(null);

  const fruit = product === 'FRUIT_SALES';
  const picked = clients.find((c) => c.id === customerId);
  // Editing keeps the rate the delivery was made at while the client is unchanged.
  const price =
    delivery && delivery.customerId === customerId && delivery.rate != null && delivery.unit
      ? { rate: delivery.rate, unit: delivery.unit }
      : picked
        ? { rate: picked.rate, unit: picked.unit }
        : null;

  const qtyNum = Number(qty);
  const computed = fruit && price && qtyNum > 0 ? lineAmount(qtyNum, price.rate) : null;
  const amountText = amountOverride ?? (computed !== null ? String(computed) : '');
  const amountNum = Number(amountText);
  const differs = fruit && computed !== null && amountText !== '' && Math.abs(amountNum - computed) > 0.005;

  function reset() {
    setCustomerId(delivery?.customerId ?? '');
    setProduct(delivery?.product ?? 'FRUIT_SALES');
    setDate(delivery?.date ?? todayLocal());
    setQty(delivery ? String(delivery.acceptedQty) : '');
    setAmountOverride(null);
    setError('');
  }

  function openSheet() {
    reset();
    if (delivery && delivery.rate != null && Math.abs(delivery.amount - lineAmount(delivery.acceptedQty, delivery.rate)) > 0.005) {
      setAmountOverride(String(delivery.amount));
    } else if (delivery && delivery.rate == null) {
      setAmountOverride(String(delivery.amount));
    }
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
      customerId,
      product: product as (typeof SALE_PRODUCTS)[number],
      date: new Date(date),
      acceptedQty: qtyNum,
      rejectedQty: rejected === '' ? null : Number(rejected),
      amount: amountNum,
      notes: String(f.get('notes') ?? ''),
    };
    startTransition(async () => {
      try {
        const result = delivery ? await updateDelivery(delivery.id, input) : await createDelivery(input);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        toast.success(delivery ? 'Delivery updated' : 'Delivery saved');
        setOpen(false);
      } finally {
        busy.current = false;
      }
    });
  }

  const noClients = clients.length === 0;
  const lockedFields = !!delivery?.locked;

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
          <Plus size={16} /> Delivery
        </button>
      )}

      {open && (
        <Sheet title={editing ? 'Edit delivery' : 'Delivery'} onClose={() => setOpen(false)}>
          {noClients ? (
            <p className="text-sm text-muted-foreground">
              No client has a price yet. An admin can add one under Clients.
            </p>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {lockedFields && (
                <p className="rounded-xl bg-muted px-4 py-3 text-xs text-muted-foreground">
                  This delivery has payments, so its client, product and date are locked. Remove the payments to change
                  them.
                </p>
              )}
              <div className="space-y-1.5">
                <label htmlFor="dl-client" className="text-sm font-bold text-foreground">Client *</label>
                <select
                  id="dl-client"
                  required
                  disabled={lockedFields}
                  value={customerId}
                  onChange={(e) => {
                    setCustomerId(e.target.value);
                    setAmountOverride(null);
                  }}
                  className={INPUT}
                >
                  <option value="" disabled>Select client…</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                {fruit && price && (
                  <p className="text-xs font-semibold text-primary">
                    {formatRupees(price.rate)} / {unitWord(price.unit)}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="dl-product" className="text-sm font-bold text-foreground">Product *</label>
                <select
                  id="dl-product"
                  disabled={lockedFields}
                  value={product}
                  onChange={(e) => {
                    setProduct(e.target.value);
                    setAmountOverride(null);
                  }}
                  className={INPUT}
                >
                  {SALE_PRODUCTS.map((p) => (
                    <option key={p} value={p}>{categoryLabel(p)}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="dl-date" className="text-sm font-bold text-foreground">Date *</label>
                <input
                  id="dl-date"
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
                  <label htmlFor="dl-qty" className="text-sm font-bold text-foreground">
                    Accepted{fruit && price ? ` (${unitWord(price.unit)})` : ''} *
                  </label>
                  <input
                    id="dl-qty"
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
                  <label htmlFor="dl-rej" className="text-sm font-bold text-foreground">Rejected</label>
                  <input
                    id="dl-rej"
                    name="rejectedQty"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    defaultValue={delivery?.rejectedQty ?? ''}
                    placeholder="0"
                    className={INPUT}
                  />
                  <p className="text-[11px] text-muted-foreground">Not charged — kept for your records.</p>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="dl-amount" className="text-sm font-bold text-foreground">Amount (₹) *</label>
                <input
                  id="dl-amount"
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
                {fruit && computed !== null && (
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
                {!fruit && <p className="text-[11px] text-muted-foreground">Type the agreed amount.</p>}
              </div>

              <div>
                <div className="space-y-1.5">
                  <label htmlFor="dl-notes" className="text-sm font-bold text-foreground">
                    Notes {differs ? '*' : <span className="text-muted-foreground font-normal">(optional)</span>}
                  </label>
                  <textarea
                    id="dl-notes"
                    name="notes"
                    required={differs}
                    rows={2}
                    defaultValue={delivery?.notes ?? ''}
                    placeholder={differs ? 'Why is the amount different?' : 'Additional notes…'}
                    className={`${INPUT} resize-none`}
                  />
                </div>
              </div>

              {error && <p role="alert" className="text-sm text-red-600 font-semibold">{error}</p>}
              <button type="submit" disabled={pending} className={PRIMARY_BUTTON}>
                {pending ? 'Saving…' : editing ? 'Save changes' : 'Save delivery'}
              </button>
            </form>
          )}
        </Sheet>
      )}
    </>
  );
}
