import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';

/** First 16 hex chars of sha256(DATABASE_URL). Never reveals the URL itself. */
export function dbFingerprint(url: string): string {
  return createHash('sha256').update(url).digest('hex').slice(0, 16);
}

/**
 * Exits 1 unless this exact database has been marked as the DEV test
 * database (FARM_TEST_DB_FINGERPRINT in .env equals its fingerprint). The
 * host alone cannot tell databases apart, so the credentials are part of
 * the fingerprint. Call this before any database access. Loads .env the same
 * way Prisma does when the variable is not already set in the environment.
 */
export function requireDevDatabase(): void {
  if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');
  const url = process.env.DATABASE_URL ?? '';
  try {
    new URL(url);
  } catch {
    console.error('Refusing to run: DATABASE_URL is missing or invalid.');
    process.exit(1);
  }
  const fingerprint = dbFingerprint(url);
  if (process.env.FARM_TEST_DB_FINGERPRINT !== fingerprint) {
    console.error('Refusing to run: this database is not marked as the DEV test database.');
    console.error(`If (and only if) this is the DEV database, add FARM_TEST_DB_FINGERPRINT=${fingerprint} to .env`);
    process.exit(1);
  }
}
