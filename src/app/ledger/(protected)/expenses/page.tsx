import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import EntryForm from '@/components/ledger/EntryForm';
import DeleteButton from '@/components/ledger/DeleteButton';
import { deleteLedgerEntry } from '@/actions/ledger';
import { toPlainAmount } from '@/lib/serialize';
import { FUND_SOURCE_STYLES } from '@/lib/ledger-schemas';
import { categoryLabel, sourceLabel } from '@/lib/ledger-labels';
import { canModifyEntry } from '@/lib/ledger-auth';
import { formatDate } from '@/lib/format';
import Money from '@/components/ledger/Money';
import PageHeader from '@/components/ledger/PageHeader';
import StatStrip from '@/components/ledger/StatStrip';

export default async function ExpensesPage() {
  const session = await auth();
  const role = (session!.user as { role: string }).role;

  const [rows, partners] = await Promise.all([
    prisma.ledgerEntry.findMany({
      // Farmer payments are shown under Buying, not here.
      where: { type: 'EXPENDITURE', purchasePayment: null },
      include: { partner: true, recordedBy: { select: { id: true, name: true } } },
      orderBy: { date: 'desc' },
    }),
    prisma.user.findMany({
      where: { role: { in: ['ADMIN', 'PARTNER'] } },
      select: { id: true, name: true },
      orderBy: { createdAt: 'asc' },
    }),
  ]);
  const entries = rows.map(toPlainAmount);

  const sum = (xs: typeof entries) => xs.reduce((t, e) => t + e.amount, 0);
  const totalSpent = sum(entries);
  const paidByPartners = sum(entries.filter((e) => e.source === 'OWN_POCKET'));
  const fromFarmMoney = sum(entries.filter((e) => e.source === 'FARM_INCOME'));

  const canChange = (e: (typeof entries)[number]) => canModifyEntry({ id: session!.user.id, role }, e);
  const editForm = (e: (typeof entries)[number]) => (
    <EntryForm
      partners={partners}
      currentUserId={session!.user.id}
      entry={{
        id: e.id,
        amount: e.amount,
        category: e.category,
        date: e.date.toISOString().split('T')[0],
        source: e.source,
        notes: e.notes,
        partnerId: e.partnerId,
      }}
    />
  );
  const deleteAction = (id: string) => async () => {
    'use server';
    return deleteLedgerEntry(id);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Expenses"
        action={<EntryForm partners={partners} currentUserId={session!.user.id} />}
      />

      <StatStrip
        stats={[
          { label: 'Spent', value: totalSpent },
          { label: 'Paid by partners', short: 'By partners', value: paidByPartners },
          { label: 'From farm money', short: 'Farm money', value: fromFarmMoney },
        ]}
      />

      {entries.length === 0 ? (
        <div className="glass-card rounded-2xl p-12 text-center">
          <p className="text-muted-foreground text-sm">No expenses yet. Tap &quot;+ Expense&quot; to record your first one.</p>
        </div>
      ) : (
        <>
          {/* Phones: one card per entry */}
          <ul className="md:hidden glass-card rounded-2xl divide-y divide-border/30">
            {entries.map((e) => (
              <li key={e.id} className="flex gap-3 px-4 py-3.5">
                <span aria-hidden className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-red-400" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="font-semibold text-foreground truncate">{categoryLabel(e.category)}</p>
                    <Money value={-e.amount} sign className="font-bold text-red-500" />
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {formatDate(e.date)} · {e.partner.name}
                    {e.source && (
                      <>
                        {' · '}
                        <span className={`font-semibold ${FUND_SOURCE_STYLES[e.source]}`}>{sourceLabel(e.source, e.partner.name)}</span>
                      </>
                    )}
                  </p>
                  {e.notes && <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{e.notes}</p>}
                  {e.recordedById && e.recordedById !== e.partnerId && (
                    <p className="text-[11px] text-muted-foreground mt-0.5">entered by {e.recordedBy?.name ?? 'another partner'}</p>
                  )}
                </div>
                {canChange(e) && (
                  <div className="shrink-0 pt-0.5 flex flex-col items-end gap-1.5">
                    {editForm(e)}
                    <DeleteButton label="entry" action={deleteAction(e.id)} />
                  </div>
                )}
              </li>
            ))}
          </ul>

          {/* Tablet and up: table */}
          <div className="hidden md:block glass-card rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border/40 bg-muted/40 text-xs font-semibold text-muted-foreground">
                    <th className="text-left px-5 py-3">Date</th>
                    <th className="text-left px-5 py-3">Category</th>
                    <th className="text-left px-5 py-3">Partner</th>
                    <th className="text-left px-5 py-3">Source</th>
                    <th className="text-right px-5 py-3">Amount</th>
                    <th className="px-5 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {entries.map((e) => (
                    <tr key={e.id} className="border-b border-border/30 last:border-0 hover:bg-muted/20 transition-colors">
                      <td className="px-5 py-3.5 text-muted-foreground font-medium whitespace-nowrap">{formatDate(e.date)}</td>
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-foreground">{categoryLabel(e.category)}</p>
                        {e.notes && <p className="text-[11px] text-muted-foreground mt-0.5 truncate max-w-[200px]">{e.notes}</p>}
                      </td>
                      <td className="px-5 py-3.5 text-foreground font-medium whitespace-nowrap">
                        {e.partner.name}
                        {e.recordedById && e.recordedById !== e.partnerId && (
                          <p className="text-[11px] text-muted-foreground mt-0.5">
                            entered by {e.recordedBy?.name ?? 'another partner'}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        {e.source ? (
                          <span className={`text-xs font-semibold ${FUND_SOURCE_STYLES[e.source]}`}>
                            {sourceLabel(e.source, e.partner.name)}
                          </span>
                        ) : (
                          <span className="text-muted-foreground text-xs">—</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Money value={-e.amount} sign className="font-bold text-red-500" />
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        {canChange(e) && (
                          <div className="flex items-center justify-end gap-3">
                            {editForm(e)}
                            <DeleteButton label="entry" action={deleteAction(e.id)} />
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
