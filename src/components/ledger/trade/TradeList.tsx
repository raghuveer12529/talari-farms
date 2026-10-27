'use client';

import { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { LayoutGrid, List } from 'lucide-react';
import Money from '@/components/ledger/Money';
import StatusChip from '@/components/ledger/sales/StatusChip';
import { formatRupees, type PayState } from '@/lib/trade';

export interface TradeItem {
  id: string;
  href: string;
  name: string;
  /** e.g. "20 Oct 2026 · Mango · 300 kg" */
  meta: string;
  amount: number;
  left: number;
  state: PayState;
  /** e.g. "7 days ago" */
  age: string;
  /** e.g. "Paid 24 Oct 2026 · UPI"; set once there's a payment. */
  paidText: string | null;
}

type View = 'cards' | 'list';

const EDGE: Record<PayState, string> = {
  UNPAID: 'border-l-amber-400',
  PART_PAID: 'border-l-sky-400',
  PAID: 'border-l-green-500',
};

const MARK_PAID =
  'shrink-0 rounded-lg bg-green-700 px-3 py-1 text-xs font-bold text-white hover:bg-green-800 transition-colors';

const viewListeners = new Set<() => void>();

function subscribeView(cb: () => void) {
  viewListeners.add(cb);
  window.addEventListener('storage', cb);
  return () => {
    viewListeners.delete(cb);
    window.removeEventListener('storage', cb);
  };
}

/** Cards or list, remembered per device; cards until the browser says otherwise. */
function useView(storageKey: string): [View, (v: View) => void] {
  const view = useSyncExternalStore<View>(
    subscribeView,
    () => {
      try {
        return localStorage.getItem(storageKey) === 'list' ? 'list' : 'cards';
      } catch {
        return 'cards';
      }
    },
    () => 'cards',
  );
  const update = (v: View) => {
    try {
      localStorage.setItem(storageKey, v);
    } catch {}
    viewListeners.forEach((cb) => cb());
  };
  return [view, update];
}

function ViewToggle({ view, onChange }: { view: View; onChange: (v: View) => void }) {
  const btn = (v: View, label: string, Icon: typeof List) => (
    <button
      type="button"
      onClick={() => onChange(v)}
      aria-pressed={view === v}
      aria-label={label}
      title={label}
      className={`flex h-8 w-9 items-center justify-center rounded-full transition-colors ${
        view === v ? 'bg-gradient-hero text-white shadow-soft' : 'text-muted-foreground hover:text-foreground'
      }`}
    >
      <Icon size={15} />
    </button>
  );
  return (
    <div className="ml-auto flex shrink-0 rounded-full border border-border/50 p-0.5 sm:order-last" role="group" aria-label="View">
      {btn('cards', 'Cards', LayoutGrid)}
      {btn('list', 'List', List)}
    </div>
  );
}

/** What sits in the bottom strip of a card, or on the right of a list row. */
function Footer({ item, onMarkPaid }: { item: TradeItem; onMarkPaid: () => void }) {
  if (item.state === 'PAID') {
    return <span className="truncate font-semibold text-green-600">✓ {item.paidText}</span>;
  }
  return (
    <>
      {item.state === 'PART_PAID' ? (
        <span className="truncate font-semibold text-sky-700">{formatRupees(item.left)} left</span>
      ) : (
        <span className="truncate text-muted-foreground">{item.age}</span>
      )}
      <button type="button" onClick={onMarkPaid} className={MARK_PAID}>
        Mark paid
      </button>
    </>
  );
}

export default function TradeList({
  items,
  labels,
  storageKey,
  picker,
  filters,
  empty,
  renderConfirm,
}: {
  items: TradeItem[];
  labels: Record<PayState, string>;
  storageKey: string;
  picker: React.ReactNode;
  filters: React.ReactNode;
  empty: React.ReactNode;
  renderConfirm: (item: TradeItem, close: () => void) => React.ReactNode;
}) {
  const [view, setView] = useView(storageKey);
  const [openId, setOpenId] = useState<string | null>(null);
  const close = () => setOpenId(null);

  return (
    <>
      {/* Phone: picker + view switch, then status filters scrolling sideways. Wider: all on one line. */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2 sm:contents">
          {picker}
          <ViewToggle view={view} onChange={setView} />
        </div>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:overflow-visible sm:px-0">{filters}</div>
      </div>

      {items.length === 0 ? (
        empty
      ) : view === 'cards' ? (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <li
              key={item.id}
              className={`glass-card flex flex-col overflow-hidden rounded-2xl border-l-4 ${EDGE[item.state]}`}
            >
              <Link href={item.href} className="block flex-1 px-4 pt-3.5 pb-3 hover:bg-muted/30 transition-colors">
                <div className="flex items-start justify-between gap-2">
                  <p className="truncate font-semibold text-foreground">{item.name}</p>
                  <StatusChip state={item.state} labels={labels} />
                </div>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">{item.meta}</p>
                <Money value={item.amount} className="mt-2 block font-display text-2xl font-bold text-foreground" />
              </Link>
              <div className="border-t border-border/30">
                {openId === item.id ? (
                  renderConfirm(item, close)
                ) : (
                  <div className="flex h-11 items-center justify-between gap-2 px-4 text-xs">
                    <Footer item={item} onMarkPaid={() => setOpenId(item.id)} />
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="glass-card divide-y divide-border/30 overflow-hidden rounded-2xl">
          {items.map((item) => {
            const canPay = item.state !== 'PAID' && openId !== item.id;
            return (
              <li key={item.id} className="relative">
                <Link href={item.href} className="block px-4 py-3 hover:bg-muted/30 transition-colors">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="truncate font-semibold text-foreground">{item.name}</p>
                    <Money value={item.amount} className="font-bold text-foreground" />
                  </div>
                  {/* Second line leaves room on the right for the Mark paid button. */}
                  <div className={`mt-1 flex min-h-7 items-center gap-2 ${canPay ? 'pr-24' : ''}`}>
                    <StatusChip state={item.state} labels={labels} />
                    <span className="truncate text-xs text-muted-foreground">
                      {item.state === 'PART_PAID' && (
                        <span className="font-semibold text-sky-700">{formatRupees(item.left)} left · </span>
                      )}
                      {item.meta}
                    </span>
                  </div>
                </Link>
                {canPay && (
                  <button
                    type="button"
                    onClick={() => setOpenId(item.id)}
                    className={`${MARK_PAID} absolute right-4 bottom-3`}
                  >
                    Mark paid
                  </button>
                )}
                {openId === item.id && <div className="border-t border-border/30">{renderConfirm(item, close)}</div>}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
