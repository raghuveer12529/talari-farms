'use client';

import { useRef, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Pencil, Plus } from 'lucide-react';
import { createClient, setClientRate } from '@/actions/sales';
import { ADD_BUTTON, INPUT, PRIMARY_BUTTON, Sheet } from '@/components/ledger/Sheet';

export interface ClientFormClient {
  id: string;
  name: string;
  unit: 'KG' | 'PIECE' | null;
  rate: number | null;
}

/** Admin only: add a client, or (with `client`) change its price. */
export default function ClientRateForm({ client }: { client?: ClientFormClient }) {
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
    const priceUnit = String(f.get('priceUnit')) as 'KG' | 'PIECE';
    const rate = Number(f.get('rate'));
    startTransition(async () => {
      try {
        const result = client
          ? await setClientRate({ customerId: client.id, priceUnit, rate })
          : await createClient({
              name: String(f.get('name') ?? ''),
              phone: String(f.get('phone') ?? ''),
              priceUnit,
              rate,
            });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        toast.success(client ? 'Price updated' : 'Client added');
        setOpen(false);
      } finally {
        busy.current = false;
      }
    });
  }

  return (
    <>
      {client ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`Edit price for ${client.name}`}
          className="shrink-0 text-muted-foreground hover:text-foreground transition-colors p-2 -m-2"
        >
          <Pencil size={15} />
        </button>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className={ADD_BUTTON}>
          <Plus size={16} /> Add client
        </button>
      )}
      {open && (
        <Sheet title={client ? client.name : 'Add client'} onClose={() => setOpen(false)}>
          <form onSubmit={handleSubmit} className="space-y-4">
            {!client && (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="cl-name" className="text-sm font-bold text-foreground">Name *</label>
                  <input id="cl-name" name="name" required maxLength={80} className={INPUT} />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="cl-phone" className="text-sm font-bold text-foreground">
                    Phone <span className="text-muted-foreground font-normal">(optional)</span>
                  </label>
                  <input id="cl-phone" name="phone" type="tel" className={INPUT} />
                </div>
              </>
            )}
            <div className="space-y-1.5">
              <label htmlFor="cl-unit" className="text-sm font-bold text-foreground">Sold by *</label>
              <select id="cl-unit" name="priceUnit" defaultValue={client?.unit ?? 'KG'} className={INPUT}>
                <option value="KG">Per kg</option>
                <option value="PIECE">Per piece</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="cl-rate" className="text-sm font-bold text-foreground">Rate (₹) *</label>
              <input
                id="cl-rate"
                name="rate"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                required
                defaultValue={client?.rate ?? ''}
                className={INPUT}
              />
              {client && (
                <p className="text-[11px] text-muted-foreground">A new rate applies to new deliveries only.</p>
              )}
            </div>
            {error && <p role="alert" className="text-sm text-red-600 font-semibold">{error}</p>}
            <button type="submit" disabled={pending} className={PRIMARY_BUTTON}>
              {pending ? 'Saving…' : client ? 'Save rate' : 'Add client'}
            </button>
          </form>
        </Sheet>
      )}
    </>
  );
}
