import { z } from 'zod';
import { money, optionalText, SALE_PRODUCTS } from '@/lib/ledger-schemas';
import { lineAmount } from '@/lib/trade';

const priceUnit = z.enum(['KG', 'PIECE']);
const paymentMode = z.enum(['UPI', 'BANK_TRANSFER', 'CASH', 'CHEQUE']);
const MISMATCH = 'Add a note explaining why the amount differs from qty × rate.';

export const clientRateSchema = z.object({
  customerId: z.string().trim().min(1, 'Client is required'),
  priceUnit,
  rate: money,
});

export const clientSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(80, 'Name is too long'),
  phone: optionalText,
  priceUnit,
  rate: money,
});

export const farmerSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(80, 'Name is too long'),
  phone: optionalText,
  notes: optionalText,
  priceUnit,
  rate: money,
});

const qtyFields = {
  date: z.coerce.date(),
  acceptedQty: z.coerce.number().refine((n) => n > 0, 'Quantity must be positive'),
  rejectedQty: z.coerce
    .number()
    .refine((n) => n >= 0, "Rejected quantity can't be negative")
    .nullish(),
  amount: money,
  notes: optionalText,
};

const deliveryBase = z.object({
  customerId: z.string().trim().min(1, 'Client is required'),
  product: z.enum(SALE_PRODUCTS),
  ...qtyFields,
});

const purchaseBase = z.object({
  farmerId: z.string().trim().min(1, 'Farmer is required'),
  ...qtyFields,
});

function amountDiffers(d: { acceptedQty: number; amount: number }, rate: number): boolean {
  return Math.abs(d.amount - lineAmount(d.acceptedQty, rate)) > 0.005;
}

/** Fruit deliveries need notes when the amount isn't qty × the client's rate. */
export function deliverySchemaFor(clientRate: number | null) {
  return deliveryBase.superRefine((d, ctx) => {
    if (d.product === 'FRUIT_SALES' && clientRate !== null && amountDiffers(d, clientRate) && !d.notes) {
      ctx.addIssue({ code: 'custom', path: ['notes'], message: MISMATCH });
    }
  });
}

export function purchaseSchemaFor(farmerRate: number) {
  return purchaseBase.superRefine((d, ctx) => {
    if (amountDiffers(d, farmerRate) && !d.notes) {
      ctx.addIssue({ code: 'custom', path: ['notes'], message: MISMATCH });
    }
  });
}

export const paymentReceivedSchema = z.object({
  amount: money,
  date: z.coerce.date(),
  mode: paymentMode,
  reference: optionalText,
  notes: optionalText,
});

/** Editing a payment: amount, date, mode, reference, notes — never who paid or from where. */
export const paymentEditSchema = paymentReceivedSchema;

export const paymentMadeSchema = paymentReceivedSchema
  .extend({
    paidFrom: z.enum(['FARM_MONEY', 'PARTNER']),
    paidById: z
      .string()
      .nullish()
      .transform((v) => v?.trim() || null),
  })
  .superRefine((d, ctx) => {
    if (d.paidFrom === 'PARTNER' && !d.paidById) {
      ctx.addIssue({ code: 'custom', path: ['paidById'], message: 'Pick the partner who paid' });
    }
    if (d.paidFrom === 'FARM_MONEY' && d.paidById) {
      ctx.addIssue({ code: 'custom', path: ['paidById'], message: "Farm money payments can't have a partner payer" });
    }
  });

export type ClientRateInput = z.infer<typeof clientRateSchema>;
export type ClientInput = z.infer<typeof clientSchema>;
export type DeliveryInput = z.infer<ReturnType<typeof deliverySchemaFor>>;
export type PaymentReceivedInput = z.infer<typeof paymentReceivedSchema>;
export type FarmerInput = z.infer<typeof farmerSchema>;
export type PurchaseInput = z.infer<ReturnType<typeof purchaseSchemaFor>>;
export type PaymentMadeInput = z.infer<typeof paymentMadeSchema>;
export type PaymentEditInput = z.infer<typeof paymentEditSchema>;
