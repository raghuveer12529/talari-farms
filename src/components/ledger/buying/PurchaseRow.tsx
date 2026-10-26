import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import Money from '@/components/ledger/Money';
import StatusChip from '@/components/ledger/sales/StatusChip';
import { qtyText } from '@/components/ledger/sales/DeliveryRow';
import { formatDate } from '@/lib/format';
import { PURCHASE_STATUS_LABELS, balanceLeft, formatRupees, payState } from '@/lib/trade';

export interface PurchaseRowData {
  id: string;
  farmerName: string;
  date: Date;
  acceptedQty: number;
  unit: 'KG' | 'PIECE';
  amount: number;
  paid: number;
}

export default function PurchaseRow({ p }: { p: PurchaseRowData }) {
  const state = payState(p.amount, p.paid);
  return (
    <li>
      <Link
        href={`/ledger/buying/${p.id}`}
        className="flex items-center gap-3 px-4 py-3.5 hover:bg-muted/30 transition-colors"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <p className="font-semibold text-foreground truncate">{p.farmerName}</p>
            <Money value={p.amount} className="font-bold text-foreground" />
          </div>
          <p className="text-xs text-muted-foreground mt-0.5 truncate">
            {formatDate(p.date)} · {qtyText(p.acceptedQty, p.unit)}
          </p>
          <div className="flex items-center gap-2 mt-1.5">
            <StatusChip state={state} labels={PURCHASE_STATUS_LABELS} />
            {state === 'PART_PAID' && (
              <span className="text-xs font-semibold text-muted-foreground">
                {formatRupees(balanceLeft(p.amount, p.paid))} left
              </span>
            )}
          </div>
        </div>
        <ChevronRight size={16} className="shrink-0 text-muted-foreground" aria-hidden />
      </Link>
    </li>
  );
}
