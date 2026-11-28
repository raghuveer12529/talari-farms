'use client';

import { useState, useMemo } from 'react';
import Money from '@/components/ledger/Money';
import PageHeader from '@/components/ledger/PageHeader';
import { shareOfLabel } from '@/lib/ledger-labels';
import { Scale, TrendingUp, TrendingDown, Landmark, ArrowRight } from 'lucide-react';

type Period = '1M' | '3M' | '6M' | '1Y' | 'ALL';

function fmt(n: number) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);
}

function getFromDate(period: Period): Date | null {
  if (period === 'ALL') return null;
  const d = new Date();
  if (period === '1M') d.setMonth(d.getMonth() - 1);
  if (period === '3M') d.setMonth(d.getMonth() - 3);
  if (period === '6M') d.setMonth(d.getMonth() - 6);
  if (period === '1Y') d.setFullYear(d.getFullYear() - 1);
  return d;
}

interface Entry {
  id: string;
  type: string;
  amount: number;
  category: string;
  date: Date;
  source: string | null;
  notes: string | null;
  partnerId: string;
  partner: { id: string; name: string };
}

interface Partner {
  id: string;
  name: string;
  role: string;
}

interface Props {
  entries: Entry[];
  partners: Partner[];
}

const PERIODS: { label: string; short: string; value: Period }[] = [
  { label: '1 month', short: '1M', value: '1M' },
  { label: '3 months', short: '3M', value: '3M' },
  { label: '6 months', short: '6M', value: '6M' },
  { label: '1 year', short: '1Y', value: '1Y' },
  { label: 'All time', short: 'All', value: 'ALL' },
];

export default function SettlementClient({ entries, partners }: Props) {
  const [period, setPeriod] = useState<Period>('ALL');

  const { filteredEntries, stats } = useMemo(() => {
    const fromDate = getFromDate(period);
    const filtered = fromDate
      ? entries.filter((e) => new Date(e.date) >= fromDate)
      : entries;

    const totalIncome = filtered.filter((e) => e.type === 'INCOME').reduce((s, e) => s + e.amount, 0);
    const totalOwnPocket = filtered.filter((e) => e.type === 'EXPENDITURE' && e.source === 'OWN_POCKET').reduce((s, e) => s + e.amount, 0);
    const totalFarmIncomeSpent = filtered.filter((e) => e.type === 'EXPENDITURE' && e.source === 'FARM_INCOME').reduce((s, e) => s + e.amount, 0);
    const equalShare = totalOwnPocket / (partners.length || 1);
    // Income the farm spent on itself is no longer distributable.
    const distributableIncome = totalIncome - totalFarmIncomeSpent;
    const incomeShare = distributableIncome / (partners.length || 1);

    const partnerStats = partners.map((p) => {
      const ownPocket = filtered.filter((e) => e.type === 'EXPENDITURE' && e.source === 'OWN_POCKET' && e.partnerId === p.id).reduce((s, e) => s + e.amount, 0);
      const income = filtered.filter((e) => e.type === 'INCOME' && e.partnerId === p.id).reduce((s, e) => s + e.amount, 0);
      const netPosition = ownPocket - equalShare;

      return { ...p, ownPocket, income, netPosition, equalShare, incomeShare };
    });

    return {
      filteredEntries: filtered,
      stats: { totalIncome, totalOwnPocket, totalFarmIncomeSpent, distributableIncome, equalShare, incomeShare, partnerStats },
    };
  }, [entries, partners, period]);

  return (
    <div className="space-y-6">
      <PageHeader title="Partners" />

      {/* Period filter */}
      <div className="grid grid-cols-5 gap-1.5 sm:flex sm:flex-wrap sm:gap-2">
        {PERIODS.map((p) => (
          <button
            key={p.value}
            onClick={() => setPeriod(p.value)}
            className={`whitespace-nowrap py-2 sm:px-4 rounded-full text-sm font-semibold transition-all ${
              period === p.value
                ? 'bg-gradient-hero text-white shadow-soft'
                : 'bg-muted text-muted-foreground hover:text-foreground hover:bg-border/60'
            }`}
          >
            <span className="sm:hidden">{p.short}</span>
            <span className="hidden sm:inline">{p.label}</span>
          </button>
        ))}
      </div>

      {/* Overall summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="glass-card rounded-2xl p-4 sm:p-5">
          <div className="flex items-center gap-2 mb-2">
            <TrendingUp size={14} className="text-green-600" />
            <span className="text-xs font-semibold text-muted-foreground">Income</span>
          </div>
          <Money value={stats.totalIncome} className="font-display text-xl font-bold text-green-600" />
          <p className="text-[11px] text-muted-foreground mt-1">
            {fmt(stats.incomeShare)} per partner{stats.totalFarmIncomeSpent > 0 ? ' after farm spending' : ''}
          </p>
        </div>

        <div className="glass-card rounded-2xl p-4 sm:p-5">
          <div className="flex items-center gap-2 mb-2">
            <TrendingDown size={14} className="text-blue-600" />
            <span className="text-xs font-semibold text-muted-foreground">Paid by partners · all spending</span>
          </div>
          <Money value={stats.totalOwnPocket} className="font-display text-xl font-bold text-blue-600" />
          <p className="text-[11px] text-muted-foreground mt-1">{fmt(stats.equalShare)} equal share</p>
        </div>

        <div className="glass-card rounded-2xl p-4 sm:p-5">
          <div className="flex items-center gap-2 mb-2">
            <Landmark size={14} className="text-primary" />
            <span className="text-xs font-semibold text-muted-foreground">Spent from farm money · all spending</span>
          </div>
          <Money value={stats.totalFarmIncomeSpent} className="font-display text-xl font-bold text-primary" />
          <p className="text-[11px] text-muted-foreground mt-1">
            {fmt(stats.distributableIncome)} left to distribute
          </p>
        </div>

      </div>
      <p className="-mt-3 text-xs text-muted-foreground">
        All spending = expenses plus payments to farmers, so these are higher than the totals on Expenses.
      </p>

      {/* Per-partner settlement */}
      <div className="space-y-4">
        <h2 className="font-bold text-foreground flex items-center gap-2">
          <Scale size={16} className="text-primary" />
          Partner net positions
        </h2>

        {stats.partnerStats.map((p) => {
          const owedOrOwes = p.netPosition >= 0 ? 'Farm owes' : 'Owes farm';
          const netAbs = Math.abs(p.netPosition);

          return (
            <div key={p.id} className="glass-card rounded-2xl p-4 sm:p-6">
              {/* Name row */}
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4 sm:mb-5">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-gradient-hero flex items-center justify-center text-white font-bold">
                    {p.name.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <p className="font-bold text-foreground">{p.name}</p>
                    <p className="text-xs text-muted-foreground capitalize">{p.role.toLowerCase()}</p>
                  </div>
                </div>
                <div className={`px-3 py-1.5 rounded-full text-sm font-bold whitespace-nowrap ${p.netPosition >= 0 ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'}`}>
                  {owedOrOwes} {fmt(netAbs)}
                </div>
              </div>

              {/* Breakdown */}
              <div className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-3">
                <div className="bg-blue-50 rounded-xl p-3">
                  <p className="text-[11px] font-semibold text-muted-foreground mb-1">Paid by {p.name}</p>
                  <Money value={p.ownPocket} className="font-bold text-blue-700" />
                  <p className="text-[10px] text-muted-foreground mt-0.5">paid for the farm</p>
                </div>
                <div className="bg-muted/50 rounded-xl p-3">
                  <p className="text-[11px] font-semibold text-muted-foreground mb-1">Equal share</p>
                  <Money value={p.equalShare} className="font-bold text-foreground" />
                  <p className="text-[10px] text-muted-foreground mt-0.5">should pay</p>
                </div>
                <div className="bg-green-50 rounded-xl p-3">
                  <p className="text-[11px] font-semibold text-muted-foreground mb-1">Income share</p>
                  <Money value={p.incomeShare} className="font-bold text-green-700" />
                  <p className="text-[10px] text-muted-foreground mt-0.5">{shareOfLabel(partners.length)}</p>
                </div>
              </div>

              {/* Net position explanation */}
              <div className="mt-4 pt-4 border-t border-border/40 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                <span className="font-semibold text-foreground">{fmt(p.ownPocket)}</span>
                <span>paid</span>
                <ArrowRight size={12} />
                <span className="font-semibold text-foreground">{fmt(p.equalShare)}</span>
                <span>equal share</span>
                <span className="ml-auto">
                  Net:{' '}
                  <Money value={p.netPosition} sign className={`font-bold ${p.netPosition >= 0 ? 'text-green-600' : 'text-red-500'}`} />
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {filteredEntries.length === 0 && (
        <div className="glass-card rounded-2xl p-12 text-center">
          <p className="text-muted-foreground text-sm">No entries found for the selected period.</p>
        </div>
      )}
    </div>
  );
}
