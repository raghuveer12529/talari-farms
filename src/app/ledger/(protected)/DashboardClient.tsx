'use client';

import { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import Money from '@/components/ledger/Money';
import SummaryCard from '@/components/ledger/SummaryCard';
import { formatDate } from '@/lib/format';

interface Entry {
  id: string;
  type: string;
  amount: number;
  category: string;
  date: Date;
  source: 'OWN_POCKET' | 'FARM_INCOME' | 'LOAN_FUNDS' | null;
  notes: string | null;
  partnerId: string;
  partner: { name: string };
}

interface Partner {
  id: string;
  name: string;
}

interface Props {
  entries: Entry[];
  partners: Partner[];
  currentUserId: string;
}

const FARM = 'FARM';

function formatCategory(cat: string) {
  const words = cat.replace(/_/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function sum(entries: Entry[]) {
  return entries.reduce((s, e) => s + e.amount, 0);
}

/** Spending grouped by category, largest first. */
function byCategory(entries: Entry[]) {
  const totals = new Map<string, number>();
  for (const e of entries) totals.set(e.category, (totals.get(e.category) ?? 0) + e.amount);
  return [...totals.entries()].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);
}

function CategoryBars({
  title,
  entries,
  tone,
  empty,
}: {
  title: string;
  entries: Entry[];
  tone: 'income' | 'spending';
  empty: string;
}) {
  const rows = byCategory(entries);
  const total = sum(entries);
  const max = rows[0]?.amount ?? 0;

  return (
    <section className="glass-card rounded-2xl p-4 sm:p-6">
      <h2 className="font-bold text-foreground mb-4">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground py-4 text-center">{empty}</p>
      ) : (
        <ul className="space-y-3.5">
          {rows.map((r) => {
            const pct = total > 0 ? Math.round((r.amount / total) * 100) : 0;
            return (
              <li key={r.category}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="font-semibold text-foreground truncate">{formatCategory(r.category)}</span>
                  <span className="shrink-0 text-muted-foreground">
                    <Money value={r.amount} className="font-semibold text-foreground" /> · {pct}%
                  </span>
                </div>
                <div className="mt-1.5 h-2 rounded-full bg-muted overflow-hidden">
                  <div
                    className={`h-full rounded-full ${tone === 'income' ? 'bg-green-600' : 'bg-primary'}`}
                    style={{ width: `${max > 0 ? Math.max((r.amount / max) * 100, 2) : 0}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function EntryList({ title, entries, showPartner }: { title: string; entries: Entry[]; showPartner: boolean }) {
  return (
    <section className="glass-card rounded-2xl p-4 sm:p-6">
      <h2 className="font-bold text-foreground mb-3">{title}</h2>
      {entries.length === 0 ? (
        <p className="text-sm text-muted-foreground py-4 text-center">Nothing here yet.</p>
      ) : (
        <ul className="divide-y divide-border/30">
          {entries.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-3 py-3">
              <div className="flex items-center gap-3 min-w-0">
                <span
                  aria-hidden
                  className={`h-2 w-2 shrink-0 rounded-full ${e.type === 'INCOME' ? 'bg-green-500' : 'bg-red-400'}`}
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground truncate">{formatCategory(e.category)}</p>
                  <p className="text-xs text-muted-foreground truncate">
                    {formatDate(e.date)}
                    {showPartner && <> · {e.partner.name}</>}
                  </p>
                </div>
              </div>
              <Money
                value={e.type === 'INCOME' ? e.amount : -e.amount}
                sign
                className={`text-sm font-bold ${e.type === 'INCOME' ? 'text-green-600' : 'text-red-500'}`}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function DashboardClient({ entries, partners, currentUserId }: Props) {
  const [view, setView] = useState<string>(FARM);
  const partner = partners.find((p) => p.id === view);
  const isMe = partner?.id === currentUserId;

  // Farm view covers everything; a partner view narrows to the entries they made.
  const shown = useMemo(
    () => (partner ? entries.filter((e) => e.partnerId === partner.id) : entries),
    [entries, partner],
  );
  const income = shown.filter((e) => e.type === 'INCOME');
  const spending = shown.filter((e) => e.type === 'EXPENDITURE');
  const incomeTotal = sum(income);
  const spendingTotal = sum(spending);

  const who = partner ? (isMe ? 'you' : partner.name) : null;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header + view picker */}
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-foreground">
          {partner ? (isMe ? 'Your' : `${partner.name}'s`) : 'Farm'} <span className="gradient-text">Overview</span>
        </h1>
        <label className="relative shrink-0">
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
      </div>

      <SummaryCard
        main={{
          label: who ? `Income minus spending recorded by ${who}` : 'Farm income minus spending',
          value: incomeTotal - spendingTotal,
          tone: 'auto',
        }}
        others={[
          { label: 'Income', value: incomeTotal, tone: 'positive' },
          { label: 'Spending', value: spendingTotal, tone: 'negative' },
        ]}
      />

      <div className="grid lg:grid-cols-2 gap-5 sm:gap-6">
        <CategoryBars title="Where the money came from" entries={income} tone="income" empty="No income recorded yet." />
        <CategoryBars title="Where the money went" entries={spending} tone="spending" empty="No spending recorded yet." />
      </div>

      <EntryList
        title={who ? (isMe ? 'Your latest entries' : `${partner!.name}'s latest entries`) : 'Latest activity'}
        entries={shown.slice(0, 8)}
        showPartner={!partner}
      />
    </div>
  );
}
