import Link from 'next/link';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { toNum } from '@/lib/serialize';
import { formatRupees } from '@/lib/trade';
import { deleteFarmer } from '@/actions/buying';
import PageHeader from '@/components/ledger/PageHeader';
import DeleteButton from '@/components/ledger/DeleteButton';
import FarmerForm from '@/components/ledger/buying/FarmerForm';

export default async function FarmersPage() {
  const session = await auth();
  const isAdmin = (session!.user as { role: string }).role === 'ADMIN';

  const rows = await prisma.farmer.findMany({ orderBy: { name: 'asc' } });
  const farmers = rows.map((f) => ({
    id: f.id,
    name: f.name,
    phone: f.phone,
    notes: f.notes,
    unit: f.priceUnit,
    rate: toNum(f.rate),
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
        <ul className="glass-card rounded-2xl divide-y divide-border/30">
          {farmers.map((f) => (
            <li key={f.id} className="flex items-center gap-3 px-4 py-3.5">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-foreground truncate">{f.name}</p>
                {(f.phone || f.notes) && (
                  <p className="text-xs text-muted-foreground mt-0.5 truncate">
                    {[f.phone, f.notes].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>
              <p className="text-sm font-bold text-foreground whitespace-nowrap">
                {formatRupees(f.rate)} / {f.unit === 'KG' ? 'kg' : 'piece'}
              </p>
              {isAdmin && (
                <div className="flex shrink-0 items-center gap-3">
                  <FarmerForm farmer={f} />
                  <DeleteButton label="farmer" action={removeFarmer(f.id)} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
