import { VERCEL_PRODUCTION } from '../config/validation.schema.js';

/** What the seed checks about the database it is about to write to. */
export interface SeedTarget {
  /** NODE_ENV is production. */
  isProduction: boolean;
  /** Vercel's VERCEL_ENV, or null. */
  vercelEnv: string | null;
  mongoUri: string;
  /** The database has at least one order. */
  hasOrders: boolean;
}

/** Command-line flags that let the seed run anyway. */
export interface SeedFlags {
  /** `--force`: seed a production database. */
  force: boolean;
  /** `--allow-remote`: seed a MongoDB that is not on this machine. */
  allowRemote: boolean;
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

/** The host of a `host:port` or `[ipv6]:port` entry, without the port. */
function hostOf(entry: string): string {
  if (entry.startsWith('[')) return entry.slice(1, entry.indexOf(']'));
  const colon = entry.lastIndexOf(':');
  return colon === -1 ? entry : entry.slice(0, colon);
}

function isLocalHost(host: string): boolean {
  const name = decodeURIComponent(host).toLowerCase();
  return (
    LOCAL_HOSTS.has(name) ||
    /^127(\.\d{1,3}){3}$/.test(name) ||
    name.endsWith('.localhost') ||
    // A Unix socket, e.g. %2Ftmp%2Fmongodb-27017.sock.
    name.startsWith('/')
  );
}

/**
 * The hosts of a `mongodb://` connection string, without credentials or
 * ports; null for `mongodb+srv://`, whose hosts come from DNS.
 */
export function mongoHosts(uri: string): string[] | null {
  const scheme = 'mongodb://';
  if (!uri.startsWith(scheme)) return null;
  const authority = uri.slice(scheme.length).split(/[/?]/, 1)[0];
  const hosts = authority.slice(authority.lastIndexOf('@') + 1);
  return hosts.split(',').map(hostOf);
}

/** Whether every host of the connection string is this machine. */
export function isLocalMongoUri(uri: string): boolean {
  const hosts = mongoHosts(uri);
  return hosts !== null && hosts.length > 0 && hosts.every(isLocalHost);
}

/**
 * Why the seed must not write to this database, or null when it may. A
 * database with orders is a live store and is always refused; production
 * needs `--force`, and a MongoDB on another machine `--allow-remote`.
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
  if (!isLocalMongoUri(target.mongoUri) && !flags.allowRemote) {
    const hosts = mongoHosts(target.mongoUri);
    const where = hosts ? hosts.join(', ') : 'a mongodb+srv:// cluster';
    return `Refusing to seed a MongoDB that is not on this machine (${where}): ${overwrites}. Run with --allow-remote to do it anyway.`;
  }
  return null;
}
