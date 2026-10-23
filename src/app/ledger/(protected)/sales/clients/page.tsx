import Link from 'next/link';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { toNum } from '@/lib/serialize';
import { formatRupees } from '@/lib/trade';
import PageHeader from '@/components/ledger/PageHeader';
import ClientRateForm from '@/components/ledger/sales/ClientRateForm';

export default async function ClientsPage() {
  const session = await auth();
  const isAdmin = (session!.user as { role: string }).role === 'ADMIN';

  const customers = await prisma.customer.findMany({
    select: { id: true, companyName: true, phone: true, priceUnit: true, rate: true },
    orderBy: { companyName: 'asc' },
  });
  const clients = customers.map((c) => ({
    id: c.id,
    name: c.companyName,
    phone: c.phone,
    unit: c.priceUnit,
    rate: c.rate == null ? null : toNum(c.rate),
  }));

  return (
    <div className="space-y-6">
      <PageHeader title="Clients" action={isAdmin ? <ClientRateForm /> : undefined} />
      <Link href="/ledger/sales" className="inline-block text-sm font-semibold text-primary hover:underline">
        ← Sales
      </Link>

      {clients.length === 0 ? (
        <div className="glass-card rounded-2xl p-12 text-center">
          <p className="text-muted-foreground text-sm">
            No clients yet.{isAdmin ? ' Tap "Add client" to add the first one.' : ' An admin can add them.'}
          </p>
        </div>
      ) : (
        <ul className="glass-card rounded-2xl divide-y divide-border/30">
          {clients.map((c) => (
            <li key={c.id} className="flex items-center gap-3 px-4 py-3.5">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-foreground truncate">{c.name}</p>
                {c.phone && <p className="text-xs text-muted-foreground mt-0.5">{c.phone}</p>}
              </div>
              <p className="text-sm font-bold text-foreground whitespace-nowrap">
                {c.rate != null && c.unit ? (
                  `${formatRupees(c.rate)} / ${c.unit === 'KG' ? 'kg' : 'piece'}`
                ) : (
                  <span className="font-normal text-muted-foreground">No price set</span>
                )}
              </p>
              {isAdmin && <ClientRateForm client={{ id: c.id, name: c.name, unit: c.unit, rate: c.rate }} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
