import type { WithOptionalTimestamps } from '../../../database/schema/common.js';
import type { firebaseServiceAccount } from '../../../database/schema/system.js';

/** Id of the one row holding the service account. */
export const FIREBASE_SERVICE_ACCOUNT_ID = 'firebase';

/**
 * The Firebase service account: the file encrypted (`CredentialCipher`'s
 * parts), and what the admin may see of it in the clear.
 */
export type FirebaseServiceAccountRecord = WithOptionalTimestamps<
  typeof firebaseServiceAccount.$inferSelect
>;
