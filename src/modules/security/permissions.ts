/**
 * Customer roles, as in nopCommerce. Guests are not customers here: a guest
 * is a `deviceId` without a Token and has no roles.
 */
export enum CustomerRole {
  Administrators = 'Administrators',
  /**
   * Operators of the infrastructure: everything an administrator may do, plus
   * restoring the database, deleting recovery points and redeploying the app.
   * Granted only with `npm run admin:grant`, never through the admin API, so
   * an administrator cannot promote themselves.
   */
  SuperAdministrators = 'SuperAdministrators',
  Registered = 'Registered',
}

/** Roles the admin API may give to or take from a customer. */
export const ASSIGNABLE_ROLES: readonly CustomerRole[] = Object.freeze([
  CustomerRole.Administrators,
  CustomerRole.Registered,
]);

/** What a role may do in the admin API, as in nopCommerce's permission records. */
export enum Permission {
  AccessAdminPanel = 'AccessAdminPanel',
  ManageCatalog = 'ManageCatalog',
  ManageOrders = 'ManageOrders',
  ManageCustomers = 'ManageCustomers',
  ManageShipping = 'ManageShipping',
  ManageSettings = 'ManageSettings',
  ManageMessageQueue = 'ManageMessageQueue',
  ManageActivityLog = 'ManageActivityLog',
  ManageDirectory = 'ManageDirectory',
  ManageCurrentCarts = 'ManageCurrentCarts',
  ManageMaintenance = 'ManageMaintenance',
  ViewReports = 'ViewReports',
  ManageContent = 'ManageContent',
  ManageMessageTemplates = 'ManageMessageTemplates',
  ManageMobileApiConfiguration = 'ManageMobileApiConfiguration',
  ManageMobileDevices = 'ManageMobileDevices',
  ManageFirebaseServiceAccount = 'ManageFirebaseServiceAccount',
  ManagePush = 'ManagePush',
  ManageCoupons = 'ManageCoupons',
  SystemDatabaseBackup = 'system.database.backup',
  SystemDatabaseRestore = 'system.database.restore',
  SystemDatabaseRecoveryRead = 'system.database.recovery.read',
  SystemDatabaseRecoveryManage = 'system.database.recovery.manage',
  SystemApplicationRead = 'system.application.read',
  SystemApplicationRedeploy = 'system.application.redeploy',
  SystemJobsRead = 'system.jobs.read',
}

/** Permissions only a super administrator holds: they change or destroy state. */
export const SUPER_ADMIN_ONLY_PERMISSIONS: readonly Permission[] =
  Object.freeze([
    Permission.SystemDatabaseRestore,
    Permission.SystemDatabaseRecoveryManage,
    Permission.SystemApplicationRedeploy,
  ]);

/**
 * Permissions of each role. Kept in code rather than the database: changing
 * who may do what is a reviewed change, and there is no cache to invalidate.
 */
export const ROLE_PERMISSIONS: Readonly<
  Record<CustomerRole, readonly Permission[]>
> = Object.freeze({
  [CustomerRole.Administrators]: Object.freeze(
    Object.values(Permission).filter(
      (permission) => !SUPER_ADMIN_ONLY_PERMISSIONS.includes(permission),
    ),
  ),
  [CustomerRole.SuperAdministrators]: Object.freeze(Object.values(Permission)),
  [CustomerRole.Registered]: Object.freeze([]),
});

/** Roles of a stored customer. Customers saved before roles existed are Registered. */
export function rolesOf(customer: { roles?: string[] | null }): string[] {
  return customer.roles ?? [CustomerRole.Registered];
}

/** The roles that grant the permission. */
export function rolesWithPermission(permission: Permission): CustomerRole[] {
  return Object.values(CustomerRole).filter((role) =>
    ROLE_PERMISSIONS[role].includes(permission),
  );
}

/** Whether any of the roles grants the permission. Unknown roles grant nothing. */
export function hasPermission(
  roles: readonly string[],
  permission: Permission,
): boolean {
  return roles.some(
    (role) =>
      isCustomerRole(role) && ROLE_PERMISSIONS[role].includes(permission),
  );
}

export function isCustomerRole(value: string): value is CustomerRole {
  return (Object.values(CustomerRole) as string[]).includes(value);
}
