import { describe, it, expect } from 'vitest';
import {
  deliverySchemaFor,
  purchaseSchemaFor,
  paymentMadeSchema,
  paymentReceivedSchema,
  clientRateSchema,
  clientSchema,
  farmerSchema,
} from '@/lib/trade-schemas';

const MSG = 'Add a note explaining why the amount differs from qty × rate.';
const fruit = { customerId: 'c1', date: '2026-01-01', product: 'FRUIT_SALES', acceptedQty: 70, amount: 17500 };

describe('deliverySchemaFor', () => {
  const schema = deliverySchemaFor(250);
  it('parses when amount equals qty x rate', () => {
    expect(schema.safeParse(fruit).success).toBe(true);
  });
  it('requires notes when amount differs', () => {
    const r = schema.safeParse({ ...fruit, amount: 17000 });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues.map((i) => i.message)).toContain(MSG);
  });
  it('accepts a differing amount with notes', () => {
    expect(schema.safeParse({ ...fruit, amount: 17000, notes: 'discount' }).success).toBe(true);
  });
  it('skips the rate check for juice', () => {
    expect(deliverySchemaFor(null).safeParse({ ...fruit, product: 'JUICE_SALES', amount: 123.45 }).success).toBe(true);
  });
});

describe('purchaseSchemaFor', () => {
  const base = { farmerId: 'f1', date: '2026-01-01', acceptedQty: 10, amount: 500 };
  it('checks rate always', () => {
    const s = purchaseSchemaFor(50);
    expect(s.safeParse(base).success).toBe(true);
    const r = s.safeParse({ ...base, amount: 400 });
    expect(r.success).toBe(false);
    expect(s.safeParse({ ...base, amount: 400, notes: 'x' }).success).toBe(true);
  });
});

describe('payments', () => {
  const base = { amount: 100, date: '2026-01-01', mode: 'UPI' };
  it('received parses', () => {
    expect(paymentReceivedSchema.safeParse(base).success).toBe(true);
  });
  it('PARTNER needs paidById', () => {
    expect(paymentMadeSchema.safeParse({ ...base, paidFrom: 'PARTNER' }).success).toBe(false);
    expect(paymentMadeSchema.safeParse({ ...base, paidFrom: 'PARTNER', paidById: 'p1' }).success).toBe(true);
  });
  it('FARM_MONEY forbids paidById', () => {
    expect(paymentMadeSchema.safeParse({ ...base, paidFrom: 'FARM_MONEY', paidById: 'p1' }).success).toBe(false);
    expect(paymentMadeSchema.safeParse({ ...base, paidFrom: 'FARM_MONEY' }).success).toBe(true);
  });
});

describe('rates and farmers', () => {
  it('parse', () => {
    expect(clientRateSchema.safeParse({ customerId: 'c', priceUnit: 'KG', rate: '250' }).success).toBe(true);
    expect(farmerSchema.safeParse({ name: '  Ram ', priceUnit: 'PIECE', rate: 5 }).data?.name).toBe('Ram');
    expect(farmerSchema.safeParse({ name: '', priceUnit: 'KG', rate: 5 }).success).toBe(false);
  });
});

describe('clientSchema', () => {
  it('accepts a named client with a price and trims blank phone to null', () => {
    const r = clientSchema.safeParse({ name: ' Lulu ', priceUnit: 'KG', rate: '250', phone: ' ' });
    expect(r.success && r.data).toMatchObject({ name: 'Lulu', rate: 250, phone: null });
  });
  it('rejects a blank name or a zero rate', () => {
    expect(clientSchema.safeParse({ name: ' ', priceUnit: 'KG', rate: 250 }).success).toBe(false);
    expect(clientSchema.safeParse({ name: 'A', priceUnit: 'KG', rate: 0 }).success).toBe(false);
  });
});
