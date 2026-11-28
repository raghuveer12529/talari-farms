import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { getChanges } from '@/lib/change-history';
import PageHeader from '@/components/ledger/PageHeader';
import PartyFilter from '@/components/ledger/trade/PartyFilter';
import { ChangeHistoryRow } from '@/components/ledger/ChangeHistory';

const PAGE_SIZE = 25;

/** Every edit and delete in the ledger, visible to all partners. Read-only by design. */
export default async function ChangesPage({ searchParams }: { searchParams: Promise<{ by?: string; page?: string }> }) {
  const { by, page: pageParam } = await searchParams;
  const page = Math.max(1, Number(pageParam) || 1);

  const [partners, { rows, total }] = await Promise.all([
    prisma.user.findMany({
      where: { role: { in: ['ADMIN', 'PARTNER'] } },
      select: { id: true, name: true },
      orderBy: { createdAt: 'asc' },
    }),
    getChanges({ userId: by || undefined, page, pageSize: PAGE_SIZE }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const pageHref = (p: number) => {
    const q = new URLSearchParams();
    if (by) q.set('by', by);
    if (p > 1) q.set('page', String(p));
    const s = q.toString();
    return s ? `/ledger/changes?${s}` : '/ledger/changes';
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Changes" />
      <p className="text-sm text-muted-foreground">
        Every edit and delete in the ledger, newest first. Nobody can change this list.
      </p>

      <div className="flex">
        <PartyFilter
          basePath="/ledger/changes"
          param="by"
          allLabel="All partners"
          options={partners.map((p) => ({ id: p.id, label: p.name }))}
        />
      </div>

      {rows.length === 0 ? (
        <div className="glass-card rounded-2xl p-12 text-center">
          <p className="text-muted-foreground text-sm">No edits or deletes yet.</p>
        </div>
      ) : (
        <ul className="glass-card divide-y divide-border/30 rounded-2xl">
          {rows.map((r) => (
            <ChangeHistoryRow key={r.id} row={r} href={r.href} />
          ))}
        </ul>
      )}

      {pages > 1 && (
        <div className="flex items-center justify-between text-sm font-semibold">
          {page > 1 ? (
            <Link href={pageHref(page - 1)} className="text-primary hover:underline">← Newer</Link>
          ) : (
            <span />
          )}
          <span className="text-muted-foreground">
            Page {page} of {pages}
          </span>
          {page < pages ? (
            <Link href={pageHref(page + 1)} className="text-primary hover:underline">Older →</Link>
          ) : (
            <span />
          )}
        </div>
      )}
    </div>
  );
}
