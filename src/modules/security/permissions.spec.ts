import {
  ASSIGNABLE_ROLES,
  CustomerRole,
  hasPermission,
  isCustomerRole,
  Permission,
  rolesOf,
  SUPER_ADMIN_ONLY_PERMISSIONS,
} from './permissions.js';

describe('permissions', () => {
  it('grants administrators every permission except the super-admin-only ones', () => {
    for (const permission of Object.values(Permission)) {
      expect(hasPermission([CustomerRole.Administrators], permission)).toBe(
        !SUPER_ADMIN_ONLY_PERMISSIONS.includes(permission),
      );
    }
  });

  it('grants super administrators every permission', () => {
    for (const permission of Object.values(Permission)) {
      expect(
        hasPermission([CustomerRole.SuperAdministrators], permission),
      ).toBe(true);
    }
  });

  it('keeps restore, recovery deletion and redeploy from plain administrators', () => {
    expect([...SUPER_ADMIN_ONLY_PERMISSIONS].sort()).toEqual([
      Permission.SystemApplicationRedeploy,
      Permission.SystemDatabaseRecoveryManage,
      Permission.SystemDatabaseRestore,
    ]);
    expect(ASSIGNABLE_ROLES).not.toContain(CustomerRole.SuperAdministrators);
  });

  it('grants registered customers no admin permission', () => {
    for (const permission of Object.values(Permission)) {
      expect(hasPermission([CustomerRole.Registered], permission)).toBe(false);
    }
  });

  it('ignores unknown roles and an empty role list', () => {
    expect(hasPermission(['Vendors'], Permission.ManageCatalog)).toBe(false);
    expect(hasPermission([], Permission.ManageCatalog)).toBe(false);
  });

  it('treats a customer saved before roles existed as Registered', () => {
    expect(rolesOf({})).toEqual(['Registered']);
    expect(rolesOf({ roles: null })).toEqual(['Registered']);
    expect(rolesOf({ roles: ['Administrators'] })).toEqual(['Administrators']);
  });

  it('recognizes only the known roles', () => {
    expect(isCustomerRole('Administrators')).toBe(true);
    expect(isCustomerRole('administrators')).toBe(false);
  });
});
