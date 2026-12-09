/** Injection token for the shared Drizzle database (see `DatabaseModule`). */
export const DATABASE = Symbol('DATABASE');

/** Injection token for the shared `pg` pool behind it. */
export const PG_POOL = Symbol('PG_POOL');

/**
 * Kept small: each serverless instance holds its own pool, and Neon's pooler
 * (PgBouncer) multiplexes the instances onto few real connections.
 */
export const MAX_POOL_SIZE = 5;

/** How long to wait for a free pooled connection before failing. */
export const CONNECTION_TIMEOUT_MS = 5_000;

/** Close idle connections early so a frozen function does not hold them. */
export const IDLE_TIMEOUT_MS = 10_000;

/** What `/health` reports about the database. */
export type DatabaseStatus = 'connected' | 'disconnected';
