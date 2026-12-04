export { isDuplicateKeyOn } from '../../database/duplicate-key.js';

/** Another category, brand or product already uses this URL slug. */
export class DuplicateSeNameError extends Error {
  constructor(readonly seName: string) {
    super(`The seName ${seName} is already in use`);
  }
}
