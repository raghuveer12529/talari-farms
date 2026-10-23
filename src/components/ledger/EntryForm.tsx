'use client';

import { useState, useTransition } from 'react';
import { createLedgerEntry } from '@/actions/ledger';
import { X, Plus } from 'lucide-react';
import { EXPENSE_CATEGORIES, SALE_PRODUCTS } from '@/lib/ledger-schemas';
import { categoryLabel } from '@/lib/ledger-labels';
import { INPUT, Reveal } from '@/components/ledger/Sheet';

const INCOME_CATEGORIES: readonly string[] = [...SALE_PRODUCTS, 'OTHER'];

export interface LedgerPartner {
  id: string;
  name: string;
}

export default function EntryForm({
  partners = [],
  currentUserId,
}: {
  partners?: LedgerPartner[];
  currentUserId?: string;
}) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<'INCOME' | 'EXPENDITURE'>('EXPENDITURE');
  const [category, setCategory] = useState('');
  const [source, setSource] = useState('');
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();

  const categories = type === 'INCOME' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  function handleTypeChange(newType: 'INCOME' | 'EXPENDITURE') {
    setType(newType);
    setCategory('');
    setSource('');
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    const data = new FormData(e.currentTarget);

    startTransition(async () => {
      const result = await createLedgerEntry(data);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setOpen(false);
      setCategory('');
      setSource('');
      setType('EXPENDITURE');
      (e.target as HTMLFormElement).reset();
    });
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-1.5 bg-gradient-hero text-white rounded-full px-4 py-2 sm:px-5 sm:py-2.5 text-sm font-semibold shadow-soft hover:shadow-glow transition-all"
      >
        <Plus size={16} /> Add<span className="hidden sm:inline"> Entry</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4 bg-foreground/20 backdrop-blur-sm">
          <div className="glass-card w-full sm:max-w-md max-h-[92dvh] overflow-y-auto rounded-t-[2rem] sm:rounded-[2rem] p-6 sm:p-8 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-elegant animate-sheet-up">
            <div className="flex items-center justify-between mb-6">
              <h2 className="font-display text-xl font-bold text-foreground">New Entry</h2>
              <button onClick={() => setOpen(false)} className="text-muted-foreground hover:text-foreground transition-colors">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Type toggle */}
              <div className="relative flex rounded-2xl border border-border/40 p-1 gap-1 bg-muted">
                {/* Sliding highlight behind the selected option */}
                <span
                  aria-hidden
                  className={`absolute top-1 bottom-1 left-1 w-[calc(50%-6px)] rounded-xl shadow-soft overflow-hidden transition-transform duration-300 ease-out motion-reduce:transition-none ${
                    type === 'EXPENDITURE' ? 'translate-x-[calc(100%+4px)]' : 'translate-x-0'
                  }`}
                >
                  <span className={`absolute inset-0 bg-green-600 transition-opacity duration-300 ${type === 'INCOME' ? 'opacity-100' : 'opacity-0'}`} />
                  <span className={`absolute inset-0 bg-gradient-hero transition-opacity duration-300 ${type === 'EXPENDITURE' ? 'opacity-100' : 'opacity-0'}`} />
                </span>
                {(['INCOME', 'EXPENDITURE'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={type === t}
                    onClick={() => handleTypeChange(t)}
                    className={`relative flex-1 py-2 rounded-xl text-sm font-semibold transition-colors duration-300 ${
                      type === t ? 'text-white' : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {t === 'INCOME' ? 'Income' : 'Expenditure'}
                  </button>
                ))}
              </div>
              <input type="hidden" name="type" value={type} />

              {/* Amount */}
              <div className="space-y-1.5">
                <label className="text-sm font-bold text-foreground">Amount (₹) *</label>
                <input name="amount" type="number" step="0.01" min="0.01" required placeholder="0.00" className={INPUT} />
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
                  {categories.map((c) => (
                    <option key={c} value={c}>{categoryLabel(c)}</option>
                  ))}
                </select>
              </div>

              {/* Source — only for expenditure */}
              <Reveal show={type === 'EXPENDITURE'}>
                <div className="space-y-1.5">
                  <label className="text-sm font-bold text-foreground">Paid from *</label>
                  <select
                    name="source"
                    required
                    disabled={type !== 'EXPENDITURE'}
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
                <Reveal show={type === 'EXPENDITURE' && source === 'OWN_POCKET'}>
                  <div className="space-y-1.5">
                    <label className="text-sm font-bold text-foreground">Paid by *</label>
                    <select
                      name="paidById"
                      defaultValue={currentUserId ?? ''}
                      disabled={!(type === 'EXPENDITURE' && source === 'OWN_POCKET')}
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
                  defaultValue={new Date().toISOString().split('T')[0]}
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
                  className={`${INPUT} resize-none`}
                />
              </div>

              {error && <p className="text-sm text-red-600 font-semibold">{error}</p>}

              <button
                type="submit"
                disabled={pending}
                className="w-full bg-gradient-hero text-white py-3 rounded-[0.875rem] font-bold text-sm mt-2 hover:opacity-90 disabled:opacity-60 transition-all"
              >
                {pending ? 'Saving…' : 'Save Entry'}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
