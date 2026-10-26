export type Period = 'THIS_MONTH' | 'LAST_MONTH' | 'ALL';

export const EVERYTHING_ELSE = 'EVERYTHING_ELSE';

/**
 * Calendar-month bounds as UTC midnights (`to` exclusive). The month itself is
 * the one `now` falls in on the Asia/Kolkata clock, because dates picked in the
 * app are stored as UTC midnight of the chosen day.
 */
export function periodRange(period: Period, now: Date): { from: Date | null; to: Date | null } {
  if (period === 'ALL') return { from: null, to: null };
  const [y, m] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit' })
    .format(now)
    .split('-')
    .map(Number);
  const offset = period === 'THIS_MONTH' ? 0 : -1;
  return {
    from: new Date(Date.UTC(y, m - 1 + offset, 1)),
    to: new Date(Date.UTC(y, m + offset, 1)),
  };
}

interface TradeRow {
  amount: number;
  paid: number;
  date: Date;
  recordedById: string;
}

export interface HomeSummaryInput {
  deliveries: TradeRow[];
  purchases: TradeRow[];
  expenses: { amount: number; category: string; date: Date; partnerId: string }[];
  /** `partnerId` (who recorded it) is optional; when present a partner view filters on it. */
  otherIncome: { amount: number; date: Date; partnerId?: string }[];
  farmMoneyInHand: number;
}

export interface HomeSummary {
  moneyIn: { deliveredWorth: number; received: number; pending: number; otherIncome: number };
  moneyOut: { boughtWorth: number; paid: number; toPay: number };
  expenses: { category: string; amount: number }[];
  farmMoneyInHand: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function buildHomeSummary(
  input: HomeSummaryInput,
  period: Period,
  now: Date,
  partnerId?: string,
): HomeSummary {
  const { from, to } = periodRange(period, now);
  const inPeriod = (d: Date) => (!from || d >= from) && (!to || d < to);

  const trade = (rows: TradeRow[]) => {
    const kept = rows.filter((r) => inPeriod(r.date) && (!partnerId || r.recordedById === partnerId));
    const worth = kept.reduce((s, r) => s + r.amount, 0);
    const paid = kept.reduce((s, r) => s + Math.min(r.paid, r.amount), 0);
    const open = kept.reduce((s, r) => s + Math.max(0, r.amount - r.paid), 0);
    return { worth: round2(worth), paid: round2(paid), open: round2(open) };
  };
  const clients = trade(input.deliveries);
  const farmers = trade(input.purchases);

  const otherIncome = input.otherIncome
    .filter((i) => inPeriod(i.date) && (!partnerId || i.partnerId === partnerId))
    .reduce((s, i) => s + i.amount, 0);

  const totals = new Map<string, number>();
  for (const e of input.expenses) {
    if (!inPeriod(e.date) || (partnerId && e.partnerId !== partnerId)) continue;
    totals.set(e.category, (totals.get(e.category) ?? 0) + e.amount);
  }
  const sorted = [...totals.entries()]
    .map(([category, amount]) => ({ category, amount: round2(amount) }))
    .sort((a, b) => b.amount - a.amount);
  const rest = sorted.slice(3).reduce((s, r) => s + r.amount, 0);
  const expenses = sorted.slice(0, 3);
  if (sorted.length > 3) expenses.push({ category: EVERYTHING_ELSE, amount: round2(rest) });

  return {
    moneyIn: { deliveredWorth: clients.worth, received: clients.paid, pending: clients.open, otherIncome: round2(otherIncome) },
    moneyOut: { boughtWorth: farmers.worth, paid: farmers.paid, toPay: farmers.open },
    expenses,
    farmMoneyInHand: input.farmMoneyInHand,
  };
}
