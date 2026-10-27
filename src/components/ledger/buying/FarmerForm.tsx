'use client';

import { useRef, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Pencil, Plus } from 'lucide-react';
import { createFarmer, updateFarmer } from '@/actions/buying';
import { ADD_BUTTON, INPUT, PRIMARY_BUTTON, Sheet } from '@/components/ledger/Sheet';

export interface FarmerFormFarmer {
  id: string;
  name: string;
  phone: string | null;
  notes: string | null;
  unit: 'KG' | 'PIECE';
  rate: number;
}

/** Admin only: add a farmer, or (with `farmer`) edit one. */
export default function FarmerForm({ farmer }: { farmer?: FarmerFormFarmer }) {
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
    const input = {
      name: String(f.get('name') ?? ''),
      phone: String(f.get('phone') ?? ''),
      notes: String(f.get('notes') ?? ''),
      priceUnit: String(f.get('priceUnit')) as 'KG' | 'PIECE',
      rate: Number(f.get('rate')),
    };
    startTransition(async () => {
      try {
        const result = farmer ? await updateFarmer(farmer.id, input) : await createFarmer(input);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        toast.success(farmer ? 'Farmer updated' : 'Farmer added');
        setOpen(false);
      } finally {
        busy.current = false;
      }
    });
  }

  return (
    <>
      {farmer ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`Edit ${farmer.name}`}
          className="shrink-0 text-muted-foreground hover:text-foreground transition-colors p-2 -m-2"
        >
          <Pencil size={15} />
        </button>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className={ADD_BUTTON}>
          <Plus size={16} /> Add farmer
        </button>
      )}
      {open && (
        <Sheet title={farmer ? 'Edit farmer' : 'Add farmer'} onClose={() => setOpen(false)}>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="fm-name" className="text-sm font-bold text-foreground">Name *</label>
              <input id="fm-name" name="name" required maxLength={80} defaultValue={farmer?.name ?? ''} className={INPUT} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="fm-phone" className="text-sm font-bold text-foreground">
                Phone <span className="text-muted-foreground font-normal">(optional)</span>
              </label>
              <input id="fm-phone" name="phone" type="tel" defaultValue={farmer?.phone ?? ''} className={INPUT} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="fm-unit" className="text-sm font-bold text-foreground">Bought by *</label>
              <select id="fm-unit" name="priceUnit" defaultValue={farmer?.unit ?? 'KG'} className={INPUT}>
                <option value="KG">Per kg</option>
                <option value="PIECE">Per piece</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="fm-rate" className="text-sm font-bold text-foreground">Rate (₹) *</label>
              <input
                id="fm-rate"
                name="rate"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                required
                defaultValue={farmer?.rate ?? ''}
                className={INPUT}
              />
              {farmer && (
                <p className="text-[11px] text-muted-foreground">A new rate applies to new purchases only.</p>
              )}
            </div>
            <div className="space-y-1.5">
              <label htmlFor="fm-notes" className="text-sm font-bold text-foreground">
                Village or notes <span className="text-muted-foreground font-normal">(optional)</span>
              </label>
              <textarea id="fm-notes" name="notes" rows={2} defaultValue={farmer?.notes ?? ''} className={`${INPUT} resize-none`} />
            </div>
            {error && <p role="alert" className="text-sm text-red-600 font-semibold">{error}</p>}
            <button type="submit" disabled={pending} className={PRIMARY_BUTTON}>
              {pending ? 'Saving…' : farmer ? 'Save farmer' : 'Add farmer'}
            </button>
          </form>
        </Sheet>
      )}
    </>
  );
}
