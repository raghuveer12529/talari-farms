import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { toPlainAmount } from '@/lib/serialize';
import DashboardClient from './DashboardClient';

export default async function LedgerDashboard() {
  const session = await auth();

  const [entryRows, partners] = await Promise.all([
    prisma.ledgerEntry.findMany({
      include: { partner: { select: { name: true } } },
      orderBy: { date: 'desc' },
    }),
    prisma.user.findMany({
      where: { role: { in: ['ADMIN', 'PARTNER'] } },
      select: { id: true, name: true },
      orderBy: { createdAt: 'asc' },
    }),
  ]);

  const entries = entryRows.map(toPlainAmount);

  return (
    <DashboardClient
      entries={entries}
      partners={partners}
      currentUserId={session!.user.id}
    />
  );
}
