import { existsSync } from 'node:fs';

/** The DEV database host. Production uses a different host. */
export const DEV_DB_HOST = 'pooled.db.prisma.io';

/**
 * Exits 1 unless DATABASE_URL points at the DEV host. Call this before any
 * database access. Loads .env the same way Prisma does when the variable
 * is not already set in the environment.
 */
export function requireDevDatabase(): void {
  if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');
  let host: string | null = null;
  try {
    host = new URL(process.env.DATABASE_URL ?? '').hostname;
  } catch {
    host = null;
  }
  if (host !== DEV_DB_HOST) {
    console.error('Refusing to run: DATABASE_URL is not the DEV database.');
    process.exit(1);
  }
}
