import Link from 'next/link';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { toNum } from '@/lib/serialize';
import PageHeader from '@/components/ledger/PageHeader';
import ClientRateForm from '@/components/ledger/sales/ClientRateForm';
import ItemCard, { CardFooter, CardGrid } from '@/components/ledger/ItemCard';

export default async function ClientsPage() {
  const session = await auth();
  const isAdmin = (session!.user as { role: string }).role === 'ADMIN';

  const customers = await prisma.customer.findMany({
    select: { id: true, companyName: true, phone: true, priceUnit: true, rate: true, _count: { select: { deliveries: true } } },
    orderBy: { companyName: 'asc' },
  });
  const clients = customers.map((c) => ({
    id: c.id,
    name: c.companyName,
    phone: c.phone,
    unit: c.priceUnit,
    rate: c.rate == null ? null : toNum(c.rate),
    deliveries: c._count.deliveries,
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
        <CardGrid>
          {clients.map((c) => (
            <ItemCard
              key={c.id}
              tile={{ initials: c.name }}
              title={c.name}
              details={[c.phone ?? 'No phone']}
              amount={c.rate}
              pill={
                c.rate != null && c.unit
                  ? { label: c.unit === 'KG' ? 'per kg' : 'per piece', tone: 'neutral' }
                  : { label: 'No price set', tone: 'neutral' }
              }
              href={`/ledger/sales?client=${c.id}`}
              footer={
                <CardFooter>
                  <span className="text-muted-foreground">
                    {c.deliveries} {c.deliveries === 1 ? 'delivery' : 'deliveries'}
                  </span>
                  {isAdmin && <ClientRateForm client={{ id: c.id, name: c.name, unit: c.unit, rate: c.rate }} />}
                </CardFooter>
              }
            />
          ))}
        </CardGrid>
      )}
    </div>
  );
}
