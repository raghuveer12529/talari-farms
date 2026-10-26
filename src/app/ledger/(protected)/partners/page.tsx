import { prisma } from '@/lib/prisma';
import SettlementClient from './SettlementClient';
import { toPlainAmount } from '@/lib/serialize';

export default async function PartnersPage() {
  const [entryRows, partners] = await Promise.all([
    prisma.ledgerEntry.findMany({ include: { partner: true }, orderBy: { date: 'desc' } }),
    prisma.user.findMany({ where: { role: { in: ['ADMIN', 'PARTNER'] } }, select: { id: true, name: true, role: true }, orderBy: { createdAt: 'asc' } }),
  ]);

  // Decimal is not serializable across the RSC boundary — hand the client
  // component plain numbers.
  const entries = entryRows.map(toPlainAmount);

  return <SettlementClient entries={entries} partners={partners} />;
}
