/** Human-readable labels for ledger categories and fund sources. */

const CATEGORY_LABELS: Record<string, string> = {
  TRANSPORT: 'Transport',
  FUEL: 'Fuel',
  PACKING: 'Packing',
  FERTILIZER_PESTICIDES: 'Fertilizer & pesticides',
  LABOUR: 'Labour',
  EQUIPMENT: 'Equipment',
  FOOD: 'Food',
  OTHER: 'Other',
  FARMER_PAYMENT: 'Paid to farmers',
  FRUIT_SALES: 'Fruit',
  JUICE_SALES: 'Juice',
  POWDER_SALES: 'Powder',
  OIL_SALES: 'Oil',
};

/** Label for a category code; legacy and unknown codes fall back to sentence case. */
export function categoryLabel(category: string): string {
  const known = CATEGORY_LABELS[category];
  if (known) return known;
  const words = category.replace(/_/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Label for where an expense was paid from. */
export function sourceLabel(
  source: 'OWN_POCKET' | 'FARM_INCOME' | 'LOAN_FUNDS',
  partnerName?: string,
): string {
  if (source === 'OWN_POCKET') return `Paid by ${partnerName || 'partner'}`;
  if (source === 'FARM_INCOME') return 'Farm money';
  return 'Loan funds';
}

/** How one partner's income share is described: "1/3 of what is left to share". */
export function shareOfLabel(partnerCount: number): string {
  return partnerCount <= 1 ? 'All of what is left to share' : `1/${partnerCount} of what is left to share`;
}
