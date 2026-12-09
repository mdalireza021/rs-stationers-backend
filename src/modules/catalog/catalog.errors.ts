export { isDuplicateKeyOn } from '../../database/duplicate-key.js';

/** Another category, brand or product already uses this URL slug. */
export class DuplicateSeNameError extends Error {
  constructor(readonly seName: string) {
    super(`The seName ${seName} is already in use`);
  }
}

/**
 * The product changed (e.g. an order took stock) every time an edit tried to
 * save it, so the edit was not saved.
 */
export class ProductChangedError extends Error {
  constructor(readonly productId: number) {
    super(`Product ${productId} kept changing while the edit was saved`);
  }
}

/** The product breaks its integrity rules (see `productIntegrityErrors`). */
export class ProductIntegrityError extends Error {
  constructor(readonly errors: string[]) {
    super(errors.join('; '));
  }
}
