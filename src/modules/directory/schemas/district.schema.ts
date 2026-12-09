import type { districts } from '../../../database/schema/directory.js';

type Row = typeof districts.$inferSelect;

/** A district (a row of `districts`); timestamps are set by the database. */
export type District = Omit<Row, 'createdAt' | 'updatedAt'> &
  Partial<Pick<Row, 'createdAt' | 'updatedAt'>>;
