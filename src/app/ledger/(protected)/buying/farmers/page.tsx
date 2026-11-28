import Link from 'next/link';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { toNum } from '@/lib/serialize';
import { deleteFarmer } from '@/actions/buying';
import PageHeader from '@/components/ledger/PageHeader';
import DeleteButton from '@/components/ledger/DeleteButton';
import FarmerForm from '@/components/ledger/buying/FarmerForm';
import ItemCard, { CardFooter, CardGrid } from '@/components/ledger/ItemCard';

export default async function FarmersPage() {
  const session = await auth();
  const isAdmin = (session!.user as { role: string }).role === 'ADMIN';

  const rows = await prisma.farmer.findMany({
    orderBy: { name: 'asc' },
    include: { _count: { select: { purchases: true } } },
  });
  const farmers = rows.map((f) => ({
    id: f.id,
    name: f.name,
    phone: f.phone,
    notes: f.notes,
    unit: f.priceUnit,
    rate: toNum(f.rate),
    purchases: f._count.purchases,
  }));

  const removeFarmer = (id: string) => async () => {
    'use server';
    return deleteFarmer(id);
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Farmers" action={isAdmin ? <FarmerForm /> : undefined} />
      <Link href="/ledger/buying" className="inline-block text-sm font-semibold text-primary hover:underline">
        ← Buying
      </Link>

      {farmers.length === 0 ? (
        <div className="glass-card rounded-2xl p-12 text-center">
          <p className="text-muted-foreground text-sm">
            No farmers yet.{isAdmin ? ' Tap "Add farmer" to add the first one.' : ' An admin can add them.'}
          </p>
        </div>
      ) : (
        <CardGrid>
          {farmers.map((f) => (
            <ItemCard
              key={f.id}
              tile={{ initials: f.name }}
              title={f.name}
              details={[f.phone ?? 'No phone', ...(f.notes ? [f.notes] : [])]}
              amount={f.rate}
              pill={{ label: f.unit === 'KG' ? 'per kg' : 'per piece', tone: 'neutral' }}
              href={`/ledger/buying?farmer=${f.id}`}
              footer={
                <CardFooter>
                  <span className="text-muted-foreground">
                    {f.purchases} {f.purchases === 1 ? 'purchase' : 'purchases'}
                  </span>
                  {isAdmin && (
                    <span className="flex shrink-0 items-center gap-3">
                      <FarmerForm farmer={f} />
                      <DeleteButton label="farmer" action={removeFarmer(f.id)} />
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
