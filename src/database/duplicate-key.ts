const UNIQUE_VIOLATION = '23505';

interface PostgresError {
  code?: string;
  constraint?: string;
  cause?: unknown;
}

function find(error: unknown): PostgresError | undefined {
  // Drizzle wraps driver errors; the original is on `cause`.
  for (
    let e = error, depth = 0;
    e && typeof e === 'object' && depth < 3;
    depth++
  ) {
    const candidate = e as PostgresError;
    if (typeof candidate.code === 'string') return candidate;
    e = candidate.cause;
  }
  return undefined;
}

/** Whether the error is PostgreSQL's unique violation (23505). */
export function isUniqueViolation(error: unknown): boolean {
  return find(error)?.code === UNIQUE_VIOLATION;
}

/**
 * Whether the error is a unique violation of the named constraint or unique
 * index (name them explicitly in the schema, e.g. `customers_email_uq`).
 */
export function isDuplicateKeyOn(error: unknown, constraint: string): boolean {
  const pgError = find(error);
  return (
    pgError?.code === UNIQUE_VIOLATION && pgError.constraint === constraint
  );
}

/** The SQLSTATE of a PostgreSQL error, however deeply the driver wrapped it. */
export function pgErrorCode(error: unknown): string | undefined {
  return find(error)?.code;
}
