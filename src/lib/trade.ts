/** Pure rules for deliveries (client trades), purchases (farmer trades) and their payments. */

import { formatNumber } from '@/lib/format';

const TOLERANCE = 0.005;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Rupees as ₹1,995 or ₹13,722.50 (en-IN grouping, decimals only when needed). */
export function formatRupees(n: number): string {
  const whole = Math.abs(n - Math.round(n)) < 1e-9;
  return (
    '₹' +
    new Intl.NumberFormat('en-IN', {
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: whole ? 0 : 2,
    }).format(n)
  );
}

/** qty × rate, rounded to paise. */
export function lineAmount(qty: number, rate: number): number {
  return round2(qty * rate);
}

export type PayState = 'UNPAID' | 'PART_PAID' | 'PAID';

export function payState(amount: number, paid: number): PayState {
  if (paid <= TOLERANCE) return 'UNPAID';
  if (paid >= amount - TOLERANCE) return 'PAID';
  return 'PART_PAID';
}

export const DELIVERY_STATUS_LABELS: Record<PayState, string> = {
  UNPAID: 'Delivered',
  PART_PAID: 'Part paid',
  PAID: 'Paid',
};

export const PURCHASE_STATUS_LABELS: Record<PayState, string> = {
  UNPAID: 'To pay',
  PART_PAID: 'Part paid',
  PAID: 'Paid',
};

export function balanceLeft(amount: number, paid: number): number {
  return Math.max(0, round2(amount - paid));
}

export function exceedsBalance(payment: number, amount: number, paid: number): boolean {
  return payment > balanceLeft(amount, paid) + TOLERANCE;
}

/** Most a payment can be edited up to: what's left plus its own amount, in paise. */
export function paymentEditMax(balance: number, paymentAmount: number): number {
  return round2(balance + paymentAmount);
}

/** Editing a payment: its current amount counts as unpaid again before checking the new one. */
export function paymentEditExceeds(newAmount: number, oldAmount: number, tradeAmount: number, paidTotal: number): boolean {
  return exceedsBalance(newAmount, tradeAmount, paidTotal - oldAmount);
}

type TradeKey = { partyId: string; date: Date; product?: string };

export function checkTradeEdit(
  current: TradeKey,
  next: TradeKey & { amount: number },
  paid: number,
): string | null {
  if (paid > 0) {
    const changed =
      current.partyId !== next.partyId ||
      current.date.getTime() !== next.date.getTime() ||
      current.product !== next.product;
    if (changed) {
      return "This has payments recorded, so the client/farmer, date and product can't be changed.";
    }
  }
  if (next.amount < paid - TOLERANCE) {
    return `Amount can't be less than the ${formatRupees(paid)} already paid.`;
  }
  return null;
}

export function checkTradeDelete(paymentCount: number): string | null {
  return paymentCount > 0 ? 'Remove its payments first.' : null;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 8 Oct 2026 (UTC, no leading zero) — dates are stored as UTC midnight. */
export function noteDate(d: Date): string {
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function paymentNote(clientName: string, deliveryDate: Date): string {
  return `Payment from ${clientName} for delivery on ${noteDate(deliveryDate)}`;
}

export function farmerPaymentNote(farmerName: string, purchaseDate: Date): string {
  return `Paid ${farmerName} for purchase on ${noteDate(purchaseDate)}`;
}

export type PaymentModeKey = 'UPI' | 'BANK_TRANSFER' | 'CASH' | 'CHEQUE';

export const PAYMENT_MODE_LABELS: Record<PaymentModeKey, string> = {
  UPI: 'UPI',
  BANK_TRANSFER: 'Bank transfer',
  CASH: 'Cash',
  CHEQUE: 'Cheque',
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** "Today", "Yesterday" or "N days ago" — both dates are UTC midnight. */
export function daysAgoText(date: Date, today: Date): string {
  const days = Math.max(0, Math.round((today.getTime() - date.getTime()) / DAY_MS));
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return `${days} days ago`;
}

export function latestPayment<M extends string>(payments: { date: Date; mode: M }[]): { date: Date; mode: M } | null {
  let latest: { date: Date; mode: M } | null = null;
  for (const p of payments) {
    if (!latest || p.date > latest.date) latest = { date: p.date, mode: p.mode };
  }
  return latest;
}

export function qtyText(qty: number, unit: 'KG' | 'PIECE' | null): string {
  const n = formatNumber(qty, 3);
  if (unit === 'KG') return `${n} kg`;
  if (unit === 'PIECE') return `${n} ${qty === 1 ? 'piece' : 'pieces'}`;
  return n;
}

/** Today in India, as UTC midnight (how trade dates are stored). */
export function todayIST(): Date {
  const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
