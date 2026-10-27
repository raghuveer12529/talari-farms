import Link from 'next/link';
import Money from '@/components/ledger/Money';
import { dateTileParts, initialsOf } from '@/lib/card-tile';

export type PillTone = 'paid' | 'outstanding' | 'partial' | 'neutral';

const PILL: Record<PillTone, string> = {
  paid: 'bg-green-100 text-green-700',
  outstanding: 'bg-amber-100 text-amber-700',
  partial: 'bg-sky-100 text-sky-700',
  neutral: 'bg-muted text-muted-foreground',
};

/** Fixed-height bottom strip shared by every card: text on the left, an action on the right. */
export function CardFooter({ children }: { children: React.ReactNode }) {
  return <div className="flex h-11 items-center justify-between gap-2 px-4 text-xs">{children}</div>;
}

/**
 * The one list card used across the ledger: a date (or initials) tile, title and
 * wrapping detail lines, the amount with a pill centred under it, then a bottom strip.
 */
export default function ItemCard({
  tile,
  title,
  details,
  amount,
  pill,
  href,
  footer,
}: {
  tile: { date: Date } | { initials: string };
  title: string;
  details: React.ReactNode[];
  /** null when there's nothing to show yet, e.g. a client with no price set. */
  amount: number | null;
  pill?: { label: string; tone: PillTone };
  href?: string;
  /** Usually a <CardFooter>; Mark paid swaps in its confirm box here. */
  footer: React.ReactNode;
}) {
  const date = 'date' in tile ? dateTileParts(tile.date) : null;
  const body = (
    <>
      <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-muted/70" aria-hidden>
        {date ? (
          <>
            <span className="font-display text-lg font-bold leading-none text-foreground">{date.day}</span>
            <span className="mt-0.5 text-[10px] font-bold text-muted-foreground">{date.month}</span>
          </>
        ) : (
          <span className="font-display text-sm font-bold text-primary">{initialsOf((tile as { initials: string }).initials)}</span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 break-words font-semibold leading-snug text-foreground">{title}</p>
        {details.map((d, i) => (
          <p key={i} className="mt-0.5 break-words text-xs text-muted-foreground">
            {d}
          </p>
        ))}
      </div>
      <div className="flex shrink-0 flex-col items-center gap-1">
        {amount !== null && <Money value={amount} className="font-display text-lg font-bold text-foreground" />}
        {pill && (
          <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap ${PILL[pill.tone]}`}>
            {pill.label}
          </span>
        )}
      </div>
    </>
  );
  const top = 'flex flex-1 items-center gap-3 px-4 py-3';
  return (
    <li className="glass-card flex flex-col overflow-hidden rounded-2xl">
      {href ? (
        <Link href={href} className={`${top} hover:bg-muted/30 transition-colors`}>
          {body}
        </Link>
      ) : (
        <div className={top}>{body}</div>
      )}
      <div className="border-t border-border/30">{footer}</div>
    </li>
  );
}

/**
 * Responsive grid every card list sits in. Cards in a row share a height; pass
 * `loose` while one card is temporarily taller (e.g. a Mark paid box is open) so
 * its neighbours don't stretch to match it.
 */
export function CardGrid({ children, loose = false }: { children: React.ReactNode; loose?: boolean }) {
  return <ul className={`grid gap-3 sm:grid-cols-2 xl:grid-cols-3 ${loose ? 'items-start' : ''}`}>{children}</ul>;
}
