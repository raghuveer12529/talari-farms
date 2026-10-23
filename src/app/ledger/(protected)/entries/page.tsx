import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import EntryForm from '@/components/ledger/EntryForm';
import DeleteButton from '@/components/ledger/DeleteButton';
import { deleteLedgerEntry } from '@/actions/ledger';
import { toPlainAmount } from '@/lib/serialize';
import { FUND_SOURCE_LABELS, FUND_SOURCE_STYLES } from '@/lib/ledger-schemas';
import { canDeleteEntry } from '@/lib/ledger-auth';
import { formatDate } from '@/lib/format';
import Money from '@/components/ledger/Money';
import PageHeader from '@/components/ledger/PageHeader';
import SummaryCard from '@/components/ledger/SummaryCard';

function formatCategory(cat: string) {
  const words = cat.replace(/_/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export default async function EntriesPage() {
  const session = await auth();
  const role = (session!.user as { role: string }).role;

  const [rows, partners] = await Promise.all([
    prisma.ledgerEntry.findMany({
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

  const totalIncome = entries.filter((e) => e.type === 'INCOME').reduce((s, e) => s + e.amount, 0);
  const totalExpenditure = entries.filter((e) => e.type === 'EXPENDITURE').reduce((s, e) => s + e.amount, 0);

  const canDelete = (e: (typeof entries)[number]) => canDeleteEntry({ id: session!.user.id, role }, e);
  const deleteAction = (id: string) => async () => {
    'use server';
    return deleteLedgerEntry(id);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Income &"
        accent="Expenditure"
        action={<EntryForm partners={partners} currentUserId={session!.user.id} />}
      />

      <SummaryCard
        main={{ label: 'Net', value: totalIncome - totalExpenditure, tone: 'auto' }}
        others={[
          { label: 'Income', value: totalIncome, tone: 'positive' },
          { label: 'Expenditure', value: totalExpenditure, tone: 'negative' },
        ]}
      />

      {entries.length === 0 ? (
        <div className="glass-card rounded-2xl p-12 text-center">
          <p className="text-muted-foreground text-sm">No entries yet. Tap &quot;Add&quot; to record your first one.</p>
        </div>
      ) : (
        <>
          {/* Phones: one card per entry */}
          <ul className="md:hidden glass-card rounded-2xl divide-y divide-border/30">
            {entries.map((e) => (
              <li key={e.id} className="flex gap-3 px-4 py-3.5">
                <span
                  aria-hidden
                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${e.type === 'INCOME' ? 'bg-green-500' : 'bg-red-400'}`}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="font-semibold text-foreground truncate">{formatCategory(e.category)}</p>
                    <Money
                      value={e.type === 'INCOME' ? e.amount : -e.amount}
                      sign
                      className={`font-bold ${e.type === 'INCOME' ? 'text-green-600' : 'text-red-500'}`}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {formatDate(e.date)} · {e.partner.name}
                    {e.source && (
                      <>
                        {' · '}
                        <span className={`font-semibold ${FUND_SOURCE_STYLES[e.source]}`}>{FUND_SOURCE_LABELS[e.source]}</span>
                      </>
                    )}
                  </p>
                  {e.notes && <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{e.notes}</p>}
                  {e.recordedById && e.recordedById !== e.partnerId && (
                    <p className="text-[11px] text-muted-foreground mt-0.5">entered by {e.recordedBy?.name ?? 'another partner'}</p>
                  )}
                </div>
                {canDelete(e) && (
                  <div className="shrink-0 pt-0.5 text-right">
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
                    <th className="text-left px-5 py-3">Type</th>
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
                        <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold ${
                          e.type === 'INCOME' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'
                        }`}>
                          {e.type === 'INCOME' ? 'Income' : 'Expense'}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-foreground">{formatCategory(e.category)}</p>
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
                            {FUND_SOURCE_LABELS[e.source]}
                          </span>
                        ) : (
                          <span className="text-muted-foreground text-xs">—</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Money
                          value={e.type === 'INCOME' ? e.amount : -e.amount}
                          sign
                          className={`font-bold ${e.type === 'INCOME' ? 'text-green-600' : 'text-red-500'}`}
                        />
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        {canDelete(e) && <DeleteButton label="entry" action={deleteAction(e.id)} />}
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
