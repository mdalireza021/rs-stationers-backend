/** Every integration test database starts with this, and nothing else does. */
export const TEST_DATABASE_PREFIX = 'rs_int_';

/** The server the integration tests create their databases on. */
export function adminDatabaseUrl(): string {
  return (
    process.env.TEST_DATABASE_URL ?? 'postgresql://localhost:5432/postgres'
  );
}

/** The database name in a connection string. */
export function databaseName(url: string): string {
  return decodeURIComponent(new URL(url).pathname.slice(1));
}

/**
 * Stops the run unless the app is connected to a throwaway database of this
 * run, before a test writes or drops anything.
 */
export function assertThrowawayDatabase(url = process.env.DATABASE_URL): void {
  const name = url ? databaseName(url) : '';
  if (!name.startsWith(TEST_DATABASE_PREFIX)) {
    throw new Error(
      `Refusing to run: connected to "${name}", not a throwaway test database`,
    );
  }
}
