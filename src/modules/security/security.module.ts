import { Module } from '@nestjs/common';
import { CustomerModule } from '../customer/customer.module.js';
import { PermissionPolicy } from './permission.policy.js';

/**
 * Admin permissions. `AuthorizationModule` (registered in `AuthModule`) finds
 * `PermissionPolicy` wherever it is provided; feature modules only use
 * `@RequirePermission()`, without importing this module.
 */
@Module({
  // For CustomerSessionService: roles are read from the customer's account.
  imports: [CustomerModule],
  providers: [PermissionPolicy],
})
export class SecurityModule {}
