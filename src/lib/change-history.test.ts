import { describe, it, expect } from 'vitest';
import { changeTime, toChangeRow } from '@/lib/change-history';

const base = {
  id: 'log-1',
  userId: 'u-raghu',
  userName: 'Raghu',
  userRole: 'ADMIN',
  entityId: 'pay-1',
  parentId: 'del-1',
  createdAt: new Date('2026-10-28T10:42:00Z'),
};

describe('toChangeRow', () => {
  it('turns an edit into one before → after line per changed field', () => {
    const row = toChangeRow({
      ...base,
      action: 'sales.payment.update',
      entity: 'DeliveryPayment',
      summary: 'Edited payment · TEST – Cafe BLR, delivery on 15 Oct 2026',
      metadata: {
        changes: [
          { field: 'amount', label: 'Amount', before: '₹9,000', after: '₹10,000' },
          { field: 'date', label: 'Date', before: '15 Oct 2026', after: '16 Oct 2026' },
        ],
      },
    });
    expect(row.who).toBe('Raghu');
    expect(row.verb).toBe('edited');
    expect(row.what).toBe('payment · TEST – Cafe BLR, delivery on 15 Oct 2026');
    expect(row.lines).toEqual(['Amount ₹9,000 → ₹10,000', 'Date 15 Oct 2026 → 16 Oct 2026']);
  });

  it('turns a delete into one line of what the entry was', () => {
    const row = toChangeRow({
      ...base,
      action: 'sales.payment.delete',
      entity: 'DeliveryPayment',
      summary: 'Deleted payment · TEST – Cafe BLR, delivery on 15 Oct 2026',
      metadata: {
        snapshot: [
          { label: 'Amount', value: '₹5,000' },
          { label: 'Date', value: '20 Oct 2026' },
          { label: 'Mode', value: 'UPI' },
        ],
      },
    });
    expect(row.verb).toBe('deleted');
    expect(row.lines).toEqual(['₹5,000 · 20 Oct 2026 · UPI']);
  });

  it('calls a rate change "changed" and copes with old records that have no details', () => {
    const row = toChangeRow({
      ...base,
      action: 'sales.rate.set',
      entity: 'Customer',
      summary: 'Set client price ₹200 per kg',
      metadata: null,
    });
    expect(row.verb).toBe('changed');
    expect(row.lines).toEqual([]);
  });
});

describe('changeTime', () => {
  it('shows history times in India time whatever the server clock is', () => {
    expect(changeTime(new Date('2026-10-28T10:42:00Z'))).toBe('28 Oct 2026, 4:12 pm');
  });
});
