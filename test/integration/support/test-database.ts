import type { Connection } from 'mongoose';
import { inject } from 'vitest';

/** Every integration test database starts with this, and nothing else does. */
export const TEST_DATABASE_PREFIX = 'rs_int_';

/**
 * Stops the run unless the app is connected to this run's throwaway replica
 * set and a database of its own, before a test writes or drops anything.
 */
export function assertThrowawayDatabase(connection: Connection): void {
  const expected = new URL(inject('mongoUri'));
  const actual = new URL(process.env.MONGODB_URI ?? '');
  const ok =
    actual.host === expected.host &&
    connection.port === Number(expected.port) &&
    connection.name.startsWith(TEST_DATABASE_PREFIX);
  if (!ok) {
    throw new Error(
      `Refusing to run: connected to "${connection.name}" on port ${connection.port}, not a throwaway test database`,
    );
  }
}
