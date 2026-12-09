/**
 * Customer roles, as in nopCommerce. Guests are not customers here: a guest
 * is a `deviceId` without a Token and has no roles.
 */
export enum CustomerRole {
  Administrators = 'Administrators',
  Registered = 'Registered',
}

/** What a role may do in the admin API, as in nopCommerce's permission records. */
export enum Permission {
  AccessAdminPanel = 'AccessAdminPanel',
  ManageCatalog = 'ManageCatalog',
  ManageOrders = 'ManageOrders',
  ManageCustomers = 'ManageCustomers',
  ManageDiscounts = 'ManageDiscounts',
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
}

/**
 * Permissions of each role. Kept in code rather than the database: changing
 * who may do what is a reviewed change, and there is no cache to invalidate.
 */
export const ROLE_PERMISSIONS: Readonly<
  Record<CustomerRole, readonly Permission[]>
> = Object.freeze({
  [CustomerRole.Administrators]: Object.freeze(Object.values(Permission)),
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
