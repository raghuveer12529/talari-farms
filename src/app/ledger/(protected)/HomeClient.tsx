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

const PERIODS: { key: Period; label: string; empty: string }[] = [
  { key: 'THIS_MONTH', label: 'This month', empty: 'this month' },
  { key: 'LAST_MONTH', label: 'Last month', empty: 'last month' },
  { key: 'ALL', label: 'All time', empty: 'yet' },
];

/** Two-segment bar: each non-zero segment keeps a visible minimum, 2px gap, rounded ends. */
function SplitBar({ a, b, aClass, bClass }: { a: number; b: number; aClass: string; bClass: string }) {
  const total = a + b;
  return (
    <div className="flex h-3 gap-0.5" aria-hidden>
      {a > 0 && (
        <div className={`h-full rounded-full ${aClass}`} style={{ flexGrow: a / total, flexBasis: 0, minWidth: 8 }} />
      )}
      {b > 0 && (
        <div className={`h-full rounded-full ${bClass}`} style={{ flexGrow: b / total, flexBasis: 0, minWidth: 8 }} />
      )}
    </div>
  );
}

function Legend({ color, label, value }: { color: string; label: string; value: number }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`h-2.5 w-2.5 rounded-full ${color}`} aria-hidden />
      <span className="text-foreground">
        {label} <Money value={value} compact={false} className="font-bold" />
      </span>
    </span>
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
        <h2 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{eyebrow}</h2>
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
            <>
              <p className="text-sm text-muted-foreground">Delivered worth</p>
              <Money value={s.moneyIn.deliveredWorth} compact={false} className="block text-2xl font-bold text-foreground mb-3" />
              <SplitBar a={s.moneyIn.received} b={s.moneyIn.pending} aClass="bg-green-600" bClass="bg-amber-500" />
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <Legend color="bg-green-600" label="Received" value={s.moneyIn.received} />
                <Legend color="bg-amber-500" label="Pending" value={s.moneyIn.pending} />
              </div>
            </>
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
            <>
              <p className="text-sm text-muted-foreground">Bought worth</p>
              <Money value={s.moneyOut.boughtWorth} compact={false} className="block text-2xl font-bold text-foreground mb-3" />
              <SplitBar a={s.moneyOut.paid} b={s.moneyOut.toPay} aClass="bg-blue-500" bClass="bg-red-500" />
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <Legend color="bg-blue-500" label="Paid" value={s.moneyOut.paid} />
                <Legend color="bg-red-500" label="To pay" value={s.moneyOut.toPay} />
              </div>
            </>
          )}
        </Block>

        <Block eyebrow="Money out · other expenses" href="/ledger/expenses">
          {s.expenses.length === 0 ? (
            <p className="text-sm text-muted-foreground py-3">No expenses {when}.</p>
          ) : (
            <ul className="space-y-3">
              {s.expenses.map((e) => (
                <li key={e.category}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="font-semibold text-foreground truncate">
                      {e.category === EVERYTHING_ELSE ? 'Everything else' : categoryLabel(e.category)}
                    </span>
                    <Money value={e.amount} compact={false} className="font-bold text-foreground shrink-0" />
                  </div>
                  <div className="mt-1.5 h-2 rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${Math.max((e.amount / expenseTotal) * 100, 3)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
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
