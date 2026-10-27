'use client';

import { recordPaymentReceived } from '@/actions/sales';
import { DELIVERY_STATUS_LABELS, formatRupees } from '@/lib/trade';
import MarkPaidBox from '@/components/ledger/trade/MarkPaidBox';
import TradeList, { type TradeItem } from '@/components/ledger/trade/TradeList';
import { toast } from 'sonner';

export default function DeliveryList({
  items,
  picker,
  filters,
  empty,
}: {
  items: TradeItem[];
  picker: React.ReactNode;
  filters: React.ReactNode;
  empty: React.ReactNode;
}) {
  return (
    <TradeList
      items={items}
      labels={DELIVERY_STATUS_LABELS}
      storageKey="ledger.sales.view"
      picker={picker}
      filters={filters}
      empty={empty}
      renderConfirm={(item, close) => (
        <MarkPaidBox
          amount={item.left}
          onCancel={close}
          onSubmit={async ({ date, mode }) => {
            const result = await recordPaymentReceived(item.id, {
              amount: item.left,
              date,
              mode,
              reference: '',
              notes: '',
            });
            if (result.ok) {
          close();
          toast.success(`Marked paid · ${item.name}`, { description: `${formatRupees(item.left)} recorded. It now shows under Paid.` });
        }
            return result;
          }}
        />
      )}
    />
  );
}
