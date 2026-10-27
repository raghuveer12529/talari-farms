import Link from 'next/link';
import { formatDate, formatDateTime } from '@/lib/format';
import type { ChangeRow } from '@/lib/change-history';

const VERB_STYLE: Record<ChangeRow['verb'], string> = {
  edited: 'text-sky-700',
  deleted: 'text-red-600',
  changed: 'text-sky-700',
};

/** One edit or delete: who did what, when, and the before → after lines. */
export function ChangeHistoryRow({ row, href }: { row: ChangeRow; href?: string | null }) {
  const what = href ? (
    <Link href={href} className="text-foreground hover:underline">
      {row.what}
    </Link>
  ) : (
    <span className="text-foreground">{row.what}</span>
  );
  return (
    <li className="px-4 py-3">
      <p className="text-sm">
        <span className="font-semibold text-foreground">{row.who}</span>{' '}
        <span className={`font-semibold ${VERB_STYLE[row.verb]}`}>{row.verb}</span> {what}
      </p>
      <p className="mt-0.5 text-xs text-muted-foreground">{formatDateTime(row.at)}</p>
      {row.lines.length > 0 && (
        <ul className="mt-1.5 space-y-0.5 text-xs text-foreground">
          {row.lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** Read-only history of a delivery or purchase, newest first, ending with who recorded it. */
export default function ChangeHistory({ rows, recorded }: { rows: ChangeRow[]; recorded: { by: string; at: Date } }) {
  return (
    <section className="space-y-3">
      <h2 className="font-display text-lg font-bold text-foreground">History</h2>
      <ul className="glass-card divide-y divide-border/30 rounded-2xl">
        {rows.length === 0 && (
          <li className="px-4 py-3 text-sm text-muted-foreground">No changes since it was recorded.</li>
        )}
        {rows.map((r) => (
          <ChangeHistoryRow key={r.id} row={r} />
        ))}
        <li className="px-4 py-3 text-xs text-muted-foreground">
          Recorded by <span className="font-semibold text-foreground">{recorded.by}</span> on {formatDate(recorded.at)}
        </li>
      </ul>
    </section>
  );
}
