import { DELIVERY_STATUS_LABELS, type PayState } from '@/lib/trade';

const STYLES: Record<PayState, string> = {
  UNPAID: 'bg-amber-100 text-amber-700',
  PART_PAID: 'bg-sky-100 text-sky-700',
  PAID: 'bg-green-100 text-green-700',
};

export default function StatusChip({
  state,
  labels = DELIVERY_STATUS_LABELS,
}: {
  state: PayState;
  labels?: Record<PayState, string>;
}) {
  return (
    <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap ${STYLES[state]}`}>
      {labels[state]}
    </span>
  );
}
