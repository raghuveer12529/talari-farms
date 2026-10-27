import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import EntryForm from '@/components/ledger/EntryForm';
import DeleteButton from '@/components/ledger/DeleteButton';
import { deleteLedgerEntry } from '@/actions/ledger';
import { toPlainAmount } from '@/lib/serialize';
import { categoryLabel } from '@/lib/ledger-labels';
import { canModifyEntry } from '@/lib/ledger-auth';
import PageHeader from '@/components/ledger/PageHeader';
import StatStrip from '@/components/ledger/StatStrip';
import ItemCard, { CardFooter, CardGrid } from '@/components/ledger/ItemCard';

/** Pill on each expense card: where the money came from (neutral — green/amber mean paid/owed). */
const SOURCE_PILL: Record<'OWN_POCKET' | 'FARM_INCOME' | 'LOAN_FUNDS', string> = {
  OWN_POCKET: 'Partner',
  FARM_INCOME: 'Farm money',
  LOAN_FUNDS: 'Loan funds',
};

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
        <CardGrid>
          {entries.map((e) => (
            <ItemCard
              key={e.id}
              tile={{ date: e.date }}
              title={categoryLabel(e.category)}
              details={[e.partner.name, ...(e.notes ? [e.notes] : [])]}
              amount={e.amount}
              pill={e.source ? { label: SOURCE_PILL[e.source], tone: 'neutral' } : undefined}
              footer={
                <CardFooter>
                  <span className="truncate text-muted-foreground">
                    Entered by {e.recordedBy?.name ?? e.partner.name}
                    {e.recordedById && e.recordedById !== e.partnerId && <> for {e.partner.name}</>}
                  </span>
                  {canChange(e) && (
                    <span className="flex shrink-0 items-center gap-3">
                      {editForm(e)}
                      <DeleteButton label="entry" action={deleteAction(e.id)} />
                    </span>
                  )}
                </CardFooter>
              }
            />
          ))}
        </CardGrid>
      )}
    </div>
  );
}
