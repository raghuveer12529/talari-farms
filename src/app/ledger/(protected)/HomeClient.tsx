'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronRight } from 'lucide-react';
import Money from '@/components/ledger/Money';
import PageHeader from '@/components/ledger/PageHeader';
import { categoryLabel } from '@/lib/ledger-labels';
import { buildHomeSummary, EVERYTHING_ELSE, type HomeSummaryInput, type Period } from '@/lib/home-summary';

interface Props {
  input: HomeSummaryInput;
  partners: { id: string; name: string }[];
  currentUserId: string;
}

const FARM = 'FARM';

// `phrase` names the period inside each block, so its figures can't be mistaken
// for the all-time totals on Sales and Buying.
const PERIODS: { key: Period; label: string; empty: string; phrase: string }[] = [
  { key: 'THIS_MONTH', label: 'This month', empty: 'this month', phrase: 'this month' },
  { key: 'LAST_MONTH', label: 'Last month', empty: 'last month', phrase: 'last month' },
  { key: 'ALL', label: 'All time', empty: 'yet', phrase: 'all time' },
];

// Same meaning, same color in every block.
const SETTLED = 'bg-green-600';
const OUTSTANDING = 'bg-amber-500';
const EXPENSE_SHADES = ['bg-orange-700', 'bg-orange-500', 'bg-orange-300', 'bg-orange-200'];

interface Part {
  label: string;
  value: number;
  color: string;
}

/** Segmented bar: each non-zero part keeps a visible minimum, 2px gap, rounded ends. */
function Bar({ parts }: { parts: Part[] }) {
  const total = parts.reduce((t, p) => t + p.value, 0);
  return (
    <div className="flex h-3 gap-0.5" aria-hidden>
      {parts
        .filter((p) => p.value > 0)
        .map((p) => (
          <div
            key={p.label}
            className={`h-full rounded-full ${p.color}`}
            style={{ flexGrow: p.value / total, flexBasis: 0, minWidth: 8 }}
          />
        ))}
    </div>
  );
}

/** Label, big total, bar, then one legend row per part with the amount right-aligned. */
function Breakdown({ label, total, parts }: { label: string; total: number; parts: Part[] }) {
  return (
    <>
      <p className="text-sm text-muted-foreground">{label}</p>
      <Money value={total} compact={false} className="block text-2xl font-bold text-foreground mb-3" />
      <Bar parts={parts} />
      <ul className="mt-3 space-y-1 text-sm">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-2">
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${p.color}`} aria-hidden />
            <span className="truncate text-foreground">{p.label}</span>
            <Money value={p.value} compact={false} className="ml-auto shrink-0 font-bold text-foreground" />
          </li>
        ))}
      </ul>
    </>
  );
}

function Block({
  eyebrow,
  href,
  children,
}: {
  eyebrow: string;
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="glass-card block rounded-2xl p-4 sm:p-6 transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-primary/30 outline-none"
    >
      <div className="flex items-center justify-between gap-3 mb-3">
        <h2 className="text-sm font-semibold text-muted-foreground">{eyebrow}</h2>
        <ChevronRight size={16} className="text-muted-foreground shrink-0" aria-hidden />
      </div>
      {children}
    </Link>
  );
}

export default function HomeClient({ input, partners, currentUserId }: Props) {
  const [view, setView] = useState<string>(FARM);
  const [period, setPeriod] = useState<Period>('THIS_MONTH');
  const partner = partners.find((p) => p.id === view);
  const when = PERIODS.find((p) => p.key === period)!.empty;
  const phrase = PERIODS.find((p) => p.key === period)!.phrase;

  const s = useMemo(
    () => buildHomeSummary(input, period, new Date(), partner?.id),
    [input, period, partner?.id],
  );
  const expenseTotal = s.expenses.reduce((t, e) => t + e.amount, 0);

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Home"
        action={
          <label className="relative block">
            <span className="sr-only">Show figures for</span>
            <select
              value={view}
              onChange={(e) => setView(e.target.value)}
              className="appearance-none rounded-full bg-muted border border-border/40 pl-4 pr-9 py-2 text-sm font-semibold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
            >
              <option value={FARM}>Farm</option>
              {partners.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id === currentUserId ? `${p.name} (me)` : p.name}
                </option>
              ))}
            </select>
            <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          </label>
        }
      />

      <div className="flex gap-2 overflow-x-auto" role="group" aria-label="Period">
        {PERIODS.map((p) => (
          <button
            key={p.key}
            type="button"
            aria-pressed={period === p.key}
            onClick={() => setPeriod(p.key)}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold border transition-colors ${
              period === p.key
                ? 'bg-primary text-primary-foreground border-primary'
                : 'bg-muted text-foreground border-border/40'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="grid lg:grid-cols-3 gap-5 sm:gap-6">
        <Block eyebrow="Money in · from clients" href="/ledger/sales">
          {s.moneyIn.deliveredWorth === 0 ? (
            <p className="text-sm text-muted-foreground py-3">No deliveries {when === 'yet' ? 'yet' : when}.</p>
          ) : (
            <Breakdown
              label={`Delivered ${phrase}`}
              total={s.moneyIn.deliveredWorth}
              parts={[
                { label: 'Received', value: s.moneyIn.received, color: SETTLED },
                { label: 'Still to get', value: s.moneyIn.pending, color: OUTSTANDING },
              ]}
            />
          )}
          {s.moneyIn.otherIncome > 0 && (
            <p className="mt-3 pt-3 border-t border-border/30 text-sm flex justify-between gap-3">
              <span className="text-muted-foreground">Other income</span>
              <Money value={s.moneyIn.otherIncome} compact={false} className="font-bold text-foreground" />
            </p>
          )}
        </Block>

        <Block eyebrow="Money out · to farmers" href="/ledger/buying">
          {s.moneyOut.boughtWorth === 0 ? (
            <p className="text-sm text-muted-foreground py-3">No purchases {when}.</p>
          ) : (
            <Breakdown
              label={`Bought ${phrase}`}
              total={s.moneyOut.boughtWorth}
              parts={[
                { label: 'Paid', value: s.moneyOut.paid, color: SETTLED },
                { label: 'Still to pay', value: s.moneyOut.toPay, color: OUTSTANDING },
              ]}
            />
          )}
        </Block>

        <Block eyebrow="Money out · other expenses" href="/ledger/expenses">
          {s.expenses.length === 0 ? (
            <p className="text-sm text-muted-foreground py-3">No expenses {when}.</p>
          ) : (
            <Breakdown
              label={`Spent ${phrase}`}
              total={expenseTotal}
              parts={s.expenses.map((e, i) => ({
                label: e.category === EVERYTHING_ELSE ? 'Everything else' : categoryLabel(e.category),
                value: e.amount,
                color: EXPENSE_SHADES[i] ?? EXPENSE_SHADES[EXPENSE_SHADES.length - 1],
              }))}
            />
          )}
        </Block>
      </div>

      <section className="glass-card rounded-2xl p-4 sm:p-6 flex items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-foreground">Farm money in hand</h2>
          <p className="text-xs text-muted-foreground">All time, whole farm</p>
        </div>
        <Money value={s.farmMoneyInHand} compact={false} className="text-2xl font-bold text-foreground" />
      </section>
    </div>
  );
}
