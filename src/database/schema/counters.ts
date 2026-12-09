import { doublePrecision, pgTable, text } from 'drizzle-orm/pg-core';

/** Named sequences for the public numeric ids (see `IdSequenceService`). */
export const counters = pgTable('counters', {
  name: text('name').primaryKey(),
  seq: doublePrecision('seq').notNull().default(0),
});
