import {
  Global,
  Inject,
  Logger,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import pg from 'pg';
import type { AppConfig } from '../config/configuration.js';
import { redactCredentials } from '../common/utils/redact.util.js';
import {
  CONNECTION_TIMEOUT_MS,
  DATABASE,
  IDLE_TIMEOUT_MS,
  MAX_POOL_SIZE,
  PG_POOL,
} from './database.constants.js';

/** Any Drizzle PostgreSQL database: `pg` in production, PGlite in tests. */
export type Database = PgDatabase<PgQueryResultHKT>;

const logger = new Logger('Postgres');

/**
 * Owns the single application-wide PostgreSQL pool. It is created once when
 * the Nest application boots; in a serverless runtime the booted application
 * (and this pool) is reused across warm invocations. Point `DATABASE_URL` at
 * Neon's pooled (`-pooler`) host in production.
 */
@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppConfig, true>): pg.Pool => {
        const app = config.get('app', { infer: true });
        const pool = new pg.Pool({
          connectionString: config.get('database.url', { infer: true }),
          application_name: app.name,
          max: MAX_POOL_SIZE,
          connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
          idleTimeoutMillis: IDLE_TIMEOUT_MS,
        });
        // An idle client erroring (e.g. Neon suspending the compute) must not
        // crash the process.
        pool.on('error', (error: Error) =>
          logger.error(`Pool error: ${redactCredentials(error.message)}`),
        );
        return pool;
      },
    },
    {
      provide: DATABASE,
      inject: [PG_POOL],
      useFactory: (pool: pg.Pool): Database => drizzle(pool),
    },
  ],
  exports: [DATABASE, PG_POOL],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(PG_POOL) private readonly pool: pg.Pool) {}

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
