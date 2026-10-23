import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import Money from '@/components/ledger/Money';
import StatusChip from './StatusChip';
import { categoryLabel } from '@/lib/ledger-labels';
import { formatDate, formatNumber } from '@/lib/format';
import { balanceLeft, formatRupees, payState } from '@/lib/trade';

export interface DeliveryRowData {
  id: string;
  clientName: string;
  date: Date;
  product: string;
  acceptedQty: number;
  unit: 'KG' | 'PIECE' | null;
  amount: number;
  paid: number;
}

export function qtyText(qty: number, unit: 'KG' | 'PIECE' | null): string {
  const n = formatNumber(qty, 3);
  if (unit === 'KG') return `${n} kg`;
  if (unit === 'PIECE') return `${n} ${qty === 1 ? 'piece' : 'pieces'}`;
  return n;
}

export default function DeliveryRow({ d }: { d: DeliveryRowData }) {
  const state = payState(d.amount, d.paid);
  return (
    <li>
      <Link
        href={`/ledger/sales/${d.id}`}
        className="flex items-center gap-3 px-4 py-3.5 hover:bg-muted/30 transition-colors"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <p className="font-semibold text-foreground truncate">{d.clientName}</p>
            <Money value={d.amount} className="font-bold text-foreground" />
          </div>
          <p className="text-xs text-muted-foreground mt-0.5 truncate">
            {formatDate(d.date)} · {categoryLabel(d.product)} · {qtyText(d.acceptedQty, d.unit)}
          </p>
          <div className="flex items-center gap-2 mt-1.5">
            <StatusChip state={state} />
            {state === 'PART_PAID' && (
              <span className="text-xs font-semibold text-muted-foreground">
                {formatRupees(balanceLeft(d.amount, d.paid))} left
              </span>
            )}
          </div>
        </div>
        <ChevronRight size={16} className="shrink-0 text-muted-foreground" aria-hidden />
      </Link>
    </li>
  );
}
