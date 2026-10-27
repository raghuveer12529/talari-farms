import Link from 'next/link';
import Money from './Money';

/** Same meaning, same color as the Home blocks: green settled, amber still outstanding. */
const TONE = {
  positive: 'text-green-600',
  outstanding: 'text-amber-600',
  neutral: 'text-foreground',
};

interface Stat {
  label: string;
  /** Shorter label for phones, e.g. "Owe us" for "Clients owe us". */
  short?: string;
  value: number;
  tone?: keyof typeof TONE;
  href?: string;
}

/** A page's headline figures in one slim row. */
export default function StatStrip({ stats }: { stats: Stat[] }) {
  return (
    <div className="glass-card flex divide-x divide-border/40 overflow-hidden rounded-2xl">
      {stats.map((s) => {
        const body = (
          <>
            <p className="truncate text-[11px] font-semibold text-muted-foreground sm:text-xs">
              {s.short ? (
                <>
                  <span className="sm:hidden">{s.short}</span>
                  <span className="hidden sm:inline">{s.label}</span>
                </>
              ) : (
                s.label
              )}
              {s.href && <span aria-hidden> ›</span>}
            </p>
            <Money value={s.value} className={`block font-display text-base font-bold sm:text-xl ${TONE[s.tone ?? 'neutral']}`} />
          </>
        );
        return s.href ? (
          <Link key={s.label} href={s.href} className="min-w-0 flex-1 px-3 py-2.5 hover:bg-muted/30 transition-colors sm:px-5">
            {body}
          </Link>
        ) : (
          <div key={s.label} className="min-w-0 flex-1 px-3 py-2.5 sm:px-5">
            {body}
          </div>
        );
      })}
    </div>
  );
}
