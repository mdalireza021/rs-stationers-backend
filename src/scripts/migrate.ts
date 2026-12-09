import { existsSync } from 'node:fs';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

/**
 * Applies the SQL migrations in `drizzle/` that have not run yet, in order.
 * Safe to re-run. Uses the direct (unpooled) connection string
 * `DATABASE_URL_UNPOOLED` when set, else `DATABASE_URL`; a pooled (PgBouncer)
 * connection is not suited to schema changes. Reads `.env` when present, or
 * name another file: `node --env-file=.env.production.local dist/scripts/migrate.js`.
 * Run with `npm run build && npm run db:migrate`.
 */
async function runMigrations(): Promise<void> {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) {
    throw new Error('Set DATABASE_URL (or DATABASE_URL_UNPOOLED) first');
  }

  const pool = new pg.Pool({ connectionString: url, max: 1 });
  try {
    await migrate(drizzle(pool), {
      migrationsFolder: `${import.meta.dirname}/../../drizzle`,
    });
    console.log('Migrations applied');
  } finally {
    await pool.end();
  }
}

runMigrations().catch((error: unknown) => {
  // Never print the connection string: drivers may echo it in errors.
  const message = error instanceof Error ? error.message : String(error);
  console.error(
    `Migration failed: ${message.replace(/postgres(ql)?:\/\/\S+/g, '<database url>')}`,
  );
  process.exitCode = 1;
});
