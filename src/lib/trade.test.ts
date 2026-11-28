import { describe, it, expect } from 'vitest';
import {
  lineAmount,
  payState,
  balanceLeft,
  exceedsBalance,
  checkTradeEdit,
  checkTradeDelete,
  formatRupees,
  paymentNote,
  farmerPaymentNote,
  DELIVERY_STATUS_LABELS,
  PURCHASE_STATUS_LABELS,
  daysAgoText,
  latestPayment,
  PAYMENT_MODE_LABELS,
  paymentEditExceeds,
  paymentEditMax,
} from '@/lib/trade';
import { farmFundsAvailable, exceedsPool } from '@/lib/ledger-pools';

describe('lineAmount', () => {
  it('rounds to paise', () => {
    expect(lineAmount(62.375, 220)).toBe(13722.5);
    expect(lineAmount(5.7, 350)).toBe(1995);
    expect(lineAmount(0.1, 3)).toBe(0.3);
  });
});

describe('payState', () => {
  it('classifies', () => {
    expect(payState(100, 0)).toBe('UNPAID');
    expect(payState(100, 40)).toBe('PART_PAID');
    expect(payState(0.3, 0.1 + 0.2)).toBe('PAID');
    expect(payState(100, 100)).toBe('PAID');
  });
  it('has labels', () => {
    expect(DELIVERY_STATUS_LABELS).toEqual({ UNPAID: 'Delivered', PART_PAID: 'Part paid', PAID: 'Paid' });
    expect(PURCHASE_STATUS_LABELS).toEqual({ UNPAID: 'To pay', PART_PAID: 'Part paid', PAID: 'Paid' });
  });
});

describe('balance', () => {
  it('never goes below zero', () => {
    expect(balanceLeft(100, 120)).toBe(0);
    expect(balanceLeft(100, 40)).toBe(60);
  });
  it('exceedsBalance', () => {
    expect(exceedsBalance(60.01, 100, 40)).toBe(true);
    expect(exceedsBalance(60, 100, 40)).toBe(false);
  });
});

describe('checkTradeEdit', () => {
  const d1 = new Date('2026-01-01');
  const d2 = new Date('2026-01-02');
  const cur = { partyId: 'a', date: d1, product: 'FRUIT_SALES' };
  it('locks fields once paid', () => {
    expect(checkTradeEdit(cur, { ...cur, date: d2, amount: 100 }, 1)).toBe(
      "This has payments recorded, so the client/farmer, date and product can't be changed.",
    );
  });
  it('allows changes when unpaid', () => {
    expect(checkTradeEdit(cur, { ...cur, date: d2, amount: 100 }, 0)).toBeNull();
  });
  it('rejects amount below paid', () => {
    expect(checkTradeEdit(cur, { ...cur, amount: 50 }, 60)).toBe("Amount can't be less than the ₹60 already paid.");
  });
});

describe('checkTradeDelete', () => {
  it('blocks when payments exist', () => {
    expect(checkTradeDelete(1)).toBe('Remove its payments first.');
    expect(checkTradeDelete(0)).toBeNull();
  });
});

describe('formatRupees', () => {
  it('groups en-IN, decimals only when needed', () => {
    expect(formatRupees(1995)).toBe('₹1,995');
    expect(formatRupees(13722.5)).toBe('₹13,722.50');
    expect(formatRupees(123456)).toBe('₹1,23,456');
  });
});

describe('farm money payments', () => {
  it('uses the shared pool rule', () => {
    expect(exceedsPool(5000, farmFundsAvailable(4000, 0))).toBe(true);
  });
});

describe('payment notes', () => {
  it('formats the client payment note', () => {
    expect(paymentNote('Lulu Mall – (HYD)', new Date('2026-10-08'))).toBe(
      'Payment from Lulu Mall – (HYD) for delivery on 8 Oct 2026',
    );
  });
  it('formats the farmer payment note', () => {
    expect(farmerPaymentNote('Parasuram', new Date('2026-10-09'))).toBe(
      'Paid Parasuram for purchase on 9 Oct 2026',
    );
  });
});

describe('daysAgoText', () => {
  const today = new Date(Date.UTC(2026, 9, 27));
  it('names today and yesterday', () => {
    expect(daysAgoText(new Date(Date.UTC(2026, 9, 27)), today)).toBe('Today');
    expect(daysAgoText(new Date(Date.UTC(2026, 9, 26)), today)).toBe('Yesterday');
  });
  it('counts days otherwise', () => {
    expect(daysAgoText(new Date(Date.UTC(2026, 9, 20)), today)).toBe('7 days ago');
    expect(daysAgoText(new Date(Date.UTC(2026, 8, 27)), today)).toBe('30 days ago');
  });
  it('treats future dates as today', () => {
    expect(daysAgoText(new Date(Date.UTC(2026, 9, 29)), today)).toBe('Today');
  });
});

describe('latestPayment', () => {
  it('returns null with no payments', () => {
    expect(latestPayment([])).toBeNull();
  });
  it('picks the latest by date', () => {
    const p = latestPayment([
      { date: new Date(Date.UTC(2026, 9, 24)), mode: 'UPI' as const },
      { date: new Date(Date.UTC(2026, 9, 25)), mode: 'CASH' as const },
      { date: new Date(Date.UTC(2026, 9, 20)), mode: 'CHEQUE' as const },
    ]);
    expect(p).toEqual({ date: new Date(Date.UTC(2026, 9, 25)), mode: 'CASH' });
  });
});

describe('PAYMENT_MODE_LABELS', () => {
  it('labels every mode', () => {
    expect(PAYMENT_MODE_LABELS).toEqual({ UPI: 'UPI', BANK_TRANSFER: 'Bank transfer', CASH: 'Cash', CHEQUE: 'Cheque' });
  });
});

describe('paymentEditExceeds', () => {
  it('allows raising a payment to pay off exactly what is left', () => {
    expect(paymentEditExceeds(18000, 9000, 18000, 9000)).toBe(false);
  });
  it('refuses a paisa more than what is left', () => {
    expect(paymentEditExceeds(18000.01, 9000, 18000, 9000)).toBe(true);
  });
  it('always allows lowering a payment', () => {
    expect(paymentEditExceeds(5000, 9000, 18000, 18000)).toBe(false);
  });
});

describe('paymentEditMax', () => {
  it('rounds to paise so the exact balance is never blocked by float noise', () => {
    expect(paymentEditMax(0.03, 0.29)).toBe(0.32);
    expect(paymentEditMax(12000, 50)).toBe(12050);
  });
});
