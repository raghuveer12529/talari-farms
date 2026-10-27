'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { createLedgerEntry, updateLedgerEntry } from '@/actions/ledger';
import { Pencil, Plus } from 'lucide-react';
import { EXPENSE_CATEGORIES } from '@/lib/ledger-schemas';
import { categoryLabel } from '@/lib/ledger-labels';
import { ADD_BUTTON, INPUT, PRIMARY_BUTTON, Reveal, Sheet } from '@/components/ledger/Sheet';
import { todayLocal } from '@/lib/format';

export interface LedgerPartner {
  id: string;
  name: string;
}

export interface EditableEntry {
  id: string;
  amount: number;
  category: string;
  date: string;
  source: string | null;
  notes: string | null;
  partnerId: string;
}

export default function EntryForm({
  partners = [],
  currentUserId,
  entry,
}: {
  partners?: LedgerPartner[];
  currentUserId?: string;
  /** When set, the form edits this expense instead of adding a new one. */
  entry?: EditableEntry;
}) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState(entry?.category ?? '');
  const [source, setSource] = useState(entry?.source === 'OWN_POCKET' || entry?.source === 'FARM_INCOME' ? entry.source : '');
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    const data = new FormData(e.currentTarget);

    startTransition(async () => {
      const result = entry ? await updateLedgerEntry(entry.id, data) : await createLedgerEntry(data);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(entry ? 'Expense updated' : 'Expense saved');
      setOpen(false);
      if (entry) return;
      setCategory('');
      setSource('');
      (e.target as HTMLFormElement).reset();
    });
  }

  return (
    <>
      {entry ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
        >
          <Pencil size={12} /> Edit
        </button>
      ) : (
        <button onClick={() => setOpen(true)} className={ADD_BUTTON}>
          <Plus size={16} /> Expense
        </button>
      )}

      {open && (
        <Sheet title={entry ? 'Edit expense' : 'New expense'} onClose={() => setOpen(false)}>
            <form onSubmit={handleSubmit} className="space-y-4">
              <input type="hidden" name="type" value="EXPENDITURE" />

              {/* Amount */}
              <div className="space-y-1.5">
                <label className="text-sm font-bold text-foreground">Amount (₹) *</label>
                <input
                  name="amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="0.00"
                  defaultValue={entry?.amount}
                  className={INPUT}
                />
              </div>

              {/* Category */}
              <div className="space-y-1.5">
                <label className="text-sm font-bold text-foreground">Category *</label>
                <select
                  name="category"
                  required
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className={INPUT}
                >
                  <option value="" disabled>Select category…</option>
                  {/* An older category from the sheet import stays selectable for its own entry. */}
                  {entry && !(EXPENSE_CATEGORIES as readonly string[]).includes(entry.category) && (
                    <option value={entry.category}>{categoryLabel(entry.category)}</option>
                  )}
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{categoryLabel(c)}</option>
                  ))}
                </select>
              </div>

              {/* Source */}
              <Reveal show>
                <div className="space-y-1.5">
                  <label className="text-sm font-bold text-foreground">Paid from *</label>
                  <select
                    name="source"
                    required
                    value={source}
                    onChange={(e) => setSource(e.target.value)}
                    className={INPUT}
                  >
                    <option value="" disabled>Select…</option>
                    <option value="OWN_POCKET">Paid by partner (adds to your capital)</option>
                    <option value="FARM_INCOME">Farm money</option>
                  </select>
                </div>
              </Reveal>

              {/* Paid by — only for own-pocket spending, where attribution
                  decides whose capital this counts as. */}
              {partners.length > 0 && (
                <Reveal show={source === 'OWN_POCKET'}>
                  <div className="space-y-1.5">
                    <label className="text-sm font-bold text-foreground">Paid by *</label>
                    <select
                      name="paidById"
                      defaultValue={entry?.partnerId ?? currentUserId ?? ''}
                      disabled={source !== 'OWN_POCKET'}
                      className={INPUT}
                    >
                      {partners.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.id === currentUserId ? `${p.name} (me)` : p.name}
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-muted-foreground">
                      Recording for a partner who is busy? Pick them here — the capital counts as theirs.
                    </p>
                  </div>
                </Reveal>
              )}

              {/* Date */}
              <div className="space-y-1.5">
                <label className="text-sm font-bold text-foreground">Date *</label>
                <input
                  name="date"
                  type="date"
                  required
                  defaultValue={entry?.date ?? todayLocal()}
                  className={INPUT}
                />
              </div>

              {/* Notes — required if OTHER */}
              <div className="space-y-1.5">
                <label className="text-sm font-bold text-foreground">
                  Notes {category === 'OTHER' ? '*' : <span className="text-muted-foreground font-normal">(optional)</span>}
                </label>
                <textarea
                  name="notes"
                  required={category === 'OTHER'}
                  rows={2}
                  placeholder={category === 'OTHER' ? 'Please describe this entry…' : 'Additional notes…'}
                  defaultValue={entry?.notes ?? ''}
                  className={`${INPUT} resize-none`}
                />
              </div>

              {error && <p className="text-sm text-red-600 font-semibold">{error}</p>}

              <button
                type="submit"
                disabled={pending}
                className={PRIMARY_BUTTON}
              >
                {pending ? 'Saving…' : entry ? 'Save changes' : 'Save expense'}
              </button>
            </form>
        </Sheet>
      )}
    </>
  );
}
