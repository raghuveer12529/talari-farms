import { z } from 'zod';

/**
 * Validation for the partner ledger (income/expenditure).
 *
 * These run on the server: the ledger forms post directly to server actions,
 * so the HTML `required` / `min` attributes are hints, not enforcement.
 */

/** Largest value Decimal(12,2) can hold — the column type used for ledger money. */
export const MAX_AMOUNT = 9_999_999_999.99;

/** A rupee amount: positive, within Decimal(12,2), and no finer than paise. */
export const money = z.coerce
  .number()
  .refine((n) => n > 0, 'Amount must be positive')
  .refine((n) => n <= MAX_AMOUNT, 'Amount is too large')
  .refine(
    (n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-9,
    'Amount cannot be finer than paise (at most 2 decimal places)',
  );

/** Optional free text: trims, and stores blank as null rather than "". */
export const optionalText = z
  .string()
  .nullish()
  .transform((v) => v?.trim() || null);

/** Expense categories offered on new entries. */
export const EXPENSE_CATEGORIES = [
  'TRANSPORT',
  'FUEL',
  'PACKING',
  'FERTILIZER_PESTICIDES',
  'LABOUR',
  'EQUIPMENT',
  'FOOD',
  'OTHER',
] as const;

/** Income categories (what was sold). */
export const SALE_PRODUCTS = ['FRUIT_SALES', 'JUICE_SALES', 'POWDER_SALES', 'OIL_SALES'] as const;

/** Category used when paying farmers for fruit bought. */
export const FARMER_PAYMENT_CATEGORY = 'FARMER_PAYMENT';

/**
 * Expense/income entry. `keepCategory` lets an edit keep an older category that is
 * no longer offered (rows imported from the sheet), as long as it isn't changed.
 */
function entrySchema(keepCategory: string | null) {
  return z
    .object({
      type: z.enum(['INCOME', 'EXPENDITURE']),
      amount: money,
      category: z.string().trim().min(1, 'Category is required'),
      date: z.coerce.date(),
      // LOAN_FUNDS is retired: historical rows keep it, new entries cannot use it.
      source: z
        .enum(['OWN_POCKET', 'FARM_INCOME'], 'Fund source must be Paid by partner or Farm money')
        .nullish(),
      notes: optionalText,
      /** Set when one partner records a spend another partner paid for. */
      paidById: z
        .string()
        .nullish()
        .transform((v) => v?.trim() || null),
    })
    .superRefine((d, ctx) => {
      if (d.type === 'INCOME') {
        ctx.addIssue({ code: 'custom', path: ['type'], message: 'Income comes from client payments in Sales.' });
      }
      if (d.paidById && d.source !== 'OWN_POCKET') {
        ctx.addIssue({
          code: 'custom',
          path: ['paidById'],
          message: 'Only money paid by a partner can be recorded on another partner\'s behalf',
        });
      }
      if (d.type === 'EXPENDITURE' && !d.source) {
        ctx.addIssue({ code: 'custom', path: ['source'], message: 'Choose who paid: farm money or a partner' });
      }
      if (
        d.type === 'EXPENDITURE' &&
        d.category !== keepCategory &&
        !(EXPENSE_CATEGORIES as readonly string[]).includes(d.category)
      ) {
        ctx.addIssue({ code: 'custom', path: ['category'], message: 'Pick a category from the list.' });
      }
      if (d.category === 'OTHER' && !d.notes) {
        ctx.addIssue({ code: 'custom', path: ['notes'], message: 'Add a note when the category is Other' });
      }
    })
    .transform((d) => ({ ...d, source: d.source ?? null }));
}

export const ledgerEntrySchema = entrySchema(null);

/** For editing an existing entry: its current category stays valid even if retired. */
export function ledgerEntryEditSchema(currentCategory: string) {
  return entrySchema(currentCategory);
}

export type LedgerEntryInput = z.infer<typeof ledgerEntrySchema>;

/**
 * Display labels for every fund source, retired values included — historical
 * entries still render. Keep exhaustive: a missing case previously fell through
 * a binary ternary and mislabelled farm income as loan funds.
 */
export const FUND_SOURCE_LABELS: Record<'OWN_POCKET' | 'FARM_INCOME' | 'LOAN_FUNDS', string> = {
  OWN_POCKET: 'Paid by partner',
  FARM_INCOME: 'Farm money',
  LOAN_FUNDS: 'Loan funds',
};

/** Tailwind text colour per fund source. */
export const FUND_SOURCE_STYLES: Record<'OWN_POCKET' | 'FARM_INCOME' | 'LOAN_FUNDS', string> = {
  OWN_POCKET: 'text-blue-600',
  FARM_INCOME: 'text-green-600',
  LOAN_FUNDS: 'text-primary',
};
