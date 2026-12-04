import { mongo } from 'mongoose';

const DUPLICATE_KEY_ERROR = 11000;

/** Another category, brand or product already uses this URL slug. */
export class DuplicateSeNameError extends Error {
  constructor(readonly seName: string) {
    super(`The seName ${seName} is already in use`);
  }
}

/** Whether the error is MongoDB's for a unique index on `field`. */
export function isDuplicateKeyOn(error: unknown, field: string): boolean {
  return (
    error instanceof mongo.MongoServerError &&
    error.code === DUPLICATE_KEY_ERROR &&
    Object.keys(
      (error.keyPattern as Record<string, unknown> | undefined) ?? {},
    ).includes(field)
  );
}
