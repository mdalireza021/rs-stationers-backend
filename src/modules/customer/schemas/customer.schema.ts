import type { WithOptionalTimestamps } from '../../../database/schema/common.js';
import type { customers } from '../../../database/schema/customer.js';
import type { CustomerProfile } from '../interfaces/customer-profile.interface.js';

type Row = WithOptionalTimestamps<typeof customers.$inferSelect>;

/** Columns that older customers may lack: code treats a missing value as the default. */
type OptionalColumn =
  | 'passwordHash'
  | 'roles'
  | 'active'
  | 'passwordChangedAt'
  | 'tokenVersion'
  | 'passwordRecoveryTokenHash'
  | 'passwordRecoveryExpiresAt'
  | 'passwordRecoveryRequestedAt'
  | 'addresses'
  | 'lastAddressId'
  | 'defaultAddressId'
  | 'deleted'
  | 'deletedAt'
  | 'deletedEmail'
  | 'deletedPhone';

/**
 * A customer (a row of `customers`). The password hash and the recovery
 * token hash are never read with it, except by `reserveLoginAttempt`.
 */
export type Customer = Omit<Row, OptionalColumn> &
  Partial<Pick<Row, OptionalColumn>> &
  CustomerProfile;
