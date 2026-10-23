import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { AddLoanForm, AddRepaymentForm } from '@/components/ledger/LoanForm';
import DeleteButton from '@/components/ledger/DeleteButton';
import { deleteLoan, deleteRepayment } from '@/actions/loans';
import { Landmark, CheckCircle2 } from 'lucide-react';
import { toPlainAmount } from '@/lib/serialize';
import { formatDate } from '@/lib/format';
import Money from '@/components/ledger/Money';
import PageHeader from '@/components/ledger/PageHeader';
import SummaryCard from '@/components/ledger/SummaryCard';

function fmt(n: number) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);
}

export default async function LoansPage() {
  const session = await auth();
  const role = (session!.user as { role: string }).role;
  const isAdmin = role === 'ADMIN';

  const loanRows = await prisma.loan.findMany({
    include: { repayments: { include: { paidBy: true }, orderBy: { date: 'desc' } } },
    orderBy: { date: 'desc' },
  });
  const loans = loanRows.map((l) => ({ ...toPlainAmount(l), repayments: l.repayments.map(toPlainAmount) }));

  const totalLoaned = loans.reduce((s, l) => s + l.amount, 0);
  const totalRepaid = loans.flatMap((l) => l.repayments).reduce((s, r) => s + r.amount, 0);
  const outstanding = totalLoaned - totalRepaid;

  return (
    <div className="space-y-6">
      <PageHeader title="Loan" accent="Tracker" action={isAdmin && <AddLoanForm />} />

      <SummaryCard
        main={{
          label: 'Outstanding',
          value: outstanding,
          tone: outstanding > 0 ? 'negative' : 'positive',
          note: outstanding > 0 ? `${fmt(outstanding / 3)} each, split equally` : undefined,
        }}
        others={[
          { label: 'Borrowed', value: totalLoaned },
          { label: 'Repaid', value: totalRepaid, tone: 'positive' },
        ]}
      />

      {/* Loan list */}
      {loans.length === 0 ? (
        <div className="glass-card rounded-2xl p-12 text-center">
          <Landmark size={32} className="text-muted-foreground mx-auto mb-3 opacity-40" />
          <p className="text-muted-foreground text-sm">No loans recorded yet.</p>
          {isAdmin && <p className="text-xs text-muted-foreground mt-1">Tap &quot;Add&quot; to record one.</p>}
        </div>
      ) : (
        <div className="space-y-5">
          {loans.map((loan) => {
            const repaid = loan.repayments.reduce((s, r) => s + r.amount, 0);
            const loanOutstanding = loan.amount - repaid;
            const isPaidOff = loanOutstanding <= 0;

            return (
              <div key={loan.id} className="glass-card rounded-2xl p-4 sm:p-6 space-y-4">
                {/* Loan header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${isPaidOff ? 'bg-green-100' : 'bg-primary/10'}`}>
                      {isPaidOff
                        ? <CheckCircle2 size={18} className="text-green-600" />
                        : <Landmark size={18} className="text-primary" />}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-bold text-foreground">{loan.source}</h3>
                        {isPaidOff && (
                          <span className="text-[10px] font-bold uppercase tracking-wider bg-green-100 text-green-700 px-2 py-0.5 rounded-full">Paid Off</span>
                        )}
                      </div>
                      {loan.description && <p className="text-sm text-muted-foreground mt-0.5">{loan.description}</p>}
                      <p className="text-[11px] text-muted-foreground mt-1">
                        Taken on {new Date(loan.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                      </p>
                    </div>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <Money value={loan.amount} className="font-display text-lg sm:text-xl font-bold text-foreground" />
                    {!isPaidOff && (
                      <p className="text-xs text-red-500 font-semibold mt-0.5 whitespace-nowrap">{fmt(loanOutstanding)} left</p>
                    )}
                  </div>
                </div>

                {/* Progress bar */}
                {loan.amount > 0 && (
                  <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-hero rounded-full transition-all"
                      style={{ width: `${Math.min((repaid / loan.amount) * 100, 100)}%` }}
                    />
                  </div>
                )}

                {/* Repayments */}
                {loan.repayments.length > 0 && (
                  <div className="border-t border-border/40 pt-4">
                    <p className="text-xs font-semibold text-muted-foreground mb-3">Repayments</p>
                    <div className="space-y-2">
                      {loan.repayments.map((r) => (
                        <div key={r.id} className="flex items-start justify-between gap-3 text-sm">
                          <div className="flex items-start gap-2 min-w-0">
                            <div className="w-1.5 h-1.5 rounded-full bg-green-500 mt-2 shrink-0" />
                            <div className="min-w-0">
                              <p className="text-foreground font-medium">{r.paidBy.name}</p>
                              <p className="text-xs text-muted-foreground">
                                {formatDate(r.date)}
                                {r.notes && <> · {r.notes}</>}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <Money value={r.amount} className="font-bold text-green-600" />
                            {isAdmin && (
                              <DeleteButton
                                label="repayment"
                                action={async () => {
                                  'use server';
                                  await deleteRepayment(r.id);
                                }}
                              />
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Actions */}
                <div className="flex items-center justify-between pt-1">
                  <AddRepaymentForm loanId={loan.id} loanSource={loan.source} />
                  {isAdmin && (
                    <DeleteButton
                      label="loan"
                      action={async () => {
                        'use server';
                        await deleteLoan(loan.id);
                      }}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
