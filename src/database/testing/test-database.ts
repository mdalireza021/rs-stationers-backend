import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import type { Database } from '../database.module.js';

export interface TestDatabase {
  db: Database;
  close: () => Promise<void>;
}

/**
 * A throwaway in-process PostgreSQL (PGlite) with every migration applied,
 * for repository tests that need real SQL. Call `close()` in `afterAll`.
 */
export async function createTestDatabase(): Promise<TestDatabase> {
  const client = new PGlite();
  const db = drizzle(client);
  await migrate(db, {
    migrationsFolder: `${import.meta.dirname}/../../../drizzle`,
  });
  return { db: db as unknown as Database, close: () => client.close() };
}
