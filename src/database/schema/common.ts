import { customType, timestamp } from 'drizzle-orm/pg-core';

/** `createdAt` / `updatedAt`, kept up to date by the repositories. */
export const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

/** A timestamptz column that returns and takes `Date`. */
export const tstz = (name: string) => timestamp(name, { withTimezone: true });

/** PostgreSQL full-text search vector (kept up to date by a trigger). */
export const tsvector = customType<{ data: string }>({
  dataType: () => 'tsvector',
});

/**
 * A row type whose timestamps are optional, as the domain code builds and
 * passes these objects around before the database stamps them.
 */
export type WithOptionalTimestamps<
  T extends { createdAt: Date; updatedAt: Date },
> = Omit<T, 'createdAt' | 'updatedAt'> &
  Partial<Pick<T, 'createdAt' | 'updatedAt'>>;
