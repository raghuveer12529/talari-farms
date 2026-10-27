'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { recordPaymentMade } from '@/actions/buying';
import { PURCHASE_STATUS_LABELS, formatRupees } from '@/lib/trade';
import MarkPaidBox, { CONFIRM_FIELD } from '@/components/ledger/trade/MarkPaidBox';
import TradeList, { type TradeItem } from '@/components/ledger/trade/TradeList';

/** Mark paid for a farmer purchase: also asks where the money came from (farm money by default). */
function PurchaseConfirm({
  item,
  close,
  partners,
  currentUserId,
}: {
  item: TradeItem;
  close: () => void;
  partners: { id: string; name: string }[];
  currentUserId: string;
}) {
  const [paidFrom, setPaidFrom] = useState<'FARM_MONEY' | 'PARTNER'>('FARM_MONEY');
  const [paidById, setPaidById] = useState(currentUserId);

  return (
    <MarkPaidBox
      amount={item.left}
      onCancel={close}
      onSubmit={async ({ date, mode }) => {
        const result = await recordPaymentMade(item.id, {
          amount: item.left,
          date,
          mode,
          reference: '',
          notes: '',
          paidFrom,
          paidById: paidFrom === 'PARTNER' ? paidById : null,
        });
        if (result.ok) {
          close();
          toast.success(`Marked paid · ${item.name}`, { description: `${formatRupees(item.left)} recorded. It now shows under Paid.` });
        }
        return result;
      }}
    >
      <div className="flex gap-2">
        <select
          aria-label="Paid from"
          value={paidFrom}
          onChange={(e) => setPaidFrom(e.target.value as 'FARM_MONEY' | 'PARTNER')}
          className={`${CONFIRM_FIELD} min-w-0 flex-1`}
        >
          <option value="FARM_MONEY">Farm money</option>
          <option value="PARTNER">Paid by partner</option>
        </select>
        {paidFrom === 'PARTNER' && (
          <select
            aria-label="Paid by"
            value={paidById}
            onChange={(e) => setPaidById(e.target.value)}
            className={`${CONFIRM_FIELD} min-w-0 flex-1`}
          >
            {partners.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        )}
      </div>
    </MarkPaidBox>
  );
}

export default function PurchaseList({
  items,
  partners,
  currentUserId,
  picker,
  filters,
  empty,
}: {
  items: TradeItem[];
  partners: { id: string; name: string }[];
  currentUserId: string;
  picker: React.ReactNode;
  filters: React.ReactNode;
  empty: React.ReactNode;
}) {
  return (
    <TradeList
      items={items}
      labels={PURCHASE_STATUS_LABELS}
      storageKey="ledger.buying.view"
      picker={picker}
      filters={filters}
      empty={empty}
      renderConfirm={(item, close) => (
        <PurchaseConfirm item={item} close={close} partners={partners} currentUserId={currentUserId} />
      )}
    />
  );
}
