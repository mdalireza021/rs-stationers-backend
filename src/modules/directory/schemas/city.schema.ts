import type { cities } from '../../../database/schema/directory.js';

type Row = typeof cities.$inferSelect;

/** A city (a row of `cities`); timestamps are set by the database. */
export type City = Omit<Row, 'createdAt' | 'updatedAt'> &
  Partial<Pick<Row, 'createdAt' | 'updatedAt'>>;
