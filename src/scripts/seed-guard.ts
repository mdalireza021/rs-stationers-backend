import { VERCEL_PRODUCTION } from '../config/validation.schema.js';

/** What the seed checks about the database it is about to write to. */
export interface SeedTarget {
  /** NODE_ENV is production. */
  isProduction: boolean;
  /** Vercel's VERCEL_ENV, or null. */
  vercelEnv: string | null;
  databaseUrl: string;
  /** The database has at least one order. */
  hasOrders: boolean;
}

/** Command-line flags that let the seed run anyway. */
export interface SeedFlags {
  /** `--force`: seed a production database. */
  force: boolean;
  /** `--allow-remote`: seed a PostgreSQL that is not on this machine. */
  allowRemote: boolean;
}

function isLocalHost(host: string): boolean {
  const name = decodeURIComponent(host)
    .toLowerCase()
    .replace(/^\[|\]$/g, '');
  return (
    name === 'localhost' ||
    name === '::1' ||
    /^127(\.\d{1,3}){3}$/.test(name) ||
    name.endsWith('.localhost') ||
    // A Unix socket directory, e.g. host=%2Fvar%2Frun%2Fpostgresql.
    name.startsWith('/')
  );
}

/**
 * The host of a `postgres://` connection string, without credentials or
 * port; null when it cannot be read. A `host` query parameter (libpq's way to
 * name a socket directory) wins over the authority, as it does for the driver.
 */
export function postgresHost(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
      return null;
    }
    return parsed.searchParams.get('host') ?? (parsed.hostname || null);
  } catch {
    return null;
  }
}

/** Whether the connection string points at this machine. */
export function isLocalPostgresUrl(url: string): boolean {
  const host = postgresHost(url);
  return host !== null && isLocalHost(host);
}

/**
 * Why the seed must not write to this database, or null when it may. A
 * database with orders is a live store and is always refused; production
 * needs `--force`, and a PostgreSQL on another machine `--allow-remote`.
 */
export function seedRefusal(
  target: SeedTarget,
  flags: SeedFlags,
): string | null {
  const overwrites =
    'it would overwrite products 1001-1003, categories 1-4, brands 1-2, shipping methods 1-2 and their rates, and discounts 1-3';
  if (target.hasOrders) {
    return `Refusing to seed a database that has orders: ${overwrites}. Seed an empty database instead.`;
  }
  const production = [
    target.isProduction ? 'NODE_ENV=production' : null,
    target.vercelEnv === VERCEL_PRODUCTION
      ? `VERCEL_ENV=${VERCEL_PRODUCTION}`
      : null,
  ].filter((reason) => reason !== null);
  if (production.length > 0 && !flags.force) {
    return `Refusing to seed a production database (${production.join(', ')}): ${overwrites}. Run with --force to do it anyway.`;
  }
  if (!isLocalPostgresUrl(target.databaseUrl) && !flags.allowRemote) {
    const host = postgresHost(target.databaseUrl) ?? 'an unreadable address';
    return `Refusing to seed a PostgreSQL that is not on this machine (${host}): ${overwrites}. Run with --allow-remote to do it anyway.`;
  }
  return null;
}
