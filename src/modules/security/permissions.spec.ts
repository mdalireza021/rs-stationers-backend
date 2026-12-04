import {
  CustomerRole,
  hasPermission,
  isCustomerRole,
  Permission,
  rolesOf,
} from './permissions.js';

describe('permissions', () => {
  it('grants administrators every permission', () => {
    for (const permission of Object.values(Permission)) {
      expect(hasPermission([CustomerRole.Administrators], permission)).toBe(
        true,
      );
    }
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
