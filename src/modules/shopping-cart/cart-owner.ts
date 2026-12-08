import { BadRequestException } from '@nestjs/common';
import type { ClientInfo } from '../../common/interfaces/client-info.interface.js';
import type { AuthenticatedCustomer } from '../auth/interfaces/authenticated-customer.interface.js';

/** Whose cart a request uses. */
export interface CartOwner {
  /** `customer:<customerId>` or `guest:<deviceId>`. */
  key: string;
  customerId: number | null;
  deviceId: string | null;
}

/** Who is shopping: the cart's owner and, for a customer, their roles. */
export interface Shopper {
  owner: CartOwner;
  /** Empty for a guest. */
  roles: readonly string[];
}

/**
 * A signed-in customer's cart follows the account; a guest's belongs to the
 * device that sent the `deviceId` header.
 */
export function cartOwner(
  customer: AuthenticatedCustomer | null | undefined,
  client: ClientInfo | undefined,
): CartOwner {
  const deviceId = client?.deviceId ?? null;
  if (customer) {
    return {
      key: `customer:${customer.customerId}`,
      customerId: customer.customerId,
      deviceId,
    };
  }
  if (!deviceId) {
    // ClientHeadersGuard already requires it; this only guards misuse.
    throw new BadRequestException({
      message: 'Invalid request headers',
      errors: ['deviceId header is required'],
    });
  }
  return { key: `guest:${deviceId}`, customerId: null, deviceId };
}
