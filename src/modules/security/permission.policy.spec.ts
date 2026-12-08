import { UnauthorizedException } from '@nestjs/common';
import type { CustomerSessionService } from '../customer/customer-session.service.js';
import type { Customer } from '../customer/schemas/customer.schema.js';
import { PermissionPolicy } from './permission.policy.js';
import { Permission } from './permissions.js';

describe('PermissionPolicy', () => {
  const loadUser = vi.fn<(user: unknown) => Promise<Partial<Customer>>>();
  const policy = new PermissionPolicy({
    loadUser,
  } as unknown as CustomerSessionService);
  const user = { customerId: 7, issuedAt: 1_700_000_000 };

  beforeEach(() => {
    loadUser.mockReset();
  });

  it('denies guests without loading anything', async () => {
    await expect(policy.granted(null, Permission.ManageSettings)).resolves.toBe(
      false,
    );
    expect(loadUser).not.toHaveBeenCalled();
  });

  it("grants what the customer's current roles allow", async () => {
    loadUser.mockResolvedValue({ roles: ['Administrators'] });

    await expect(policy.granted(user, Permission.ManageSettings)).resolves.toBe(
      true,
    );
    expect(loadUser).toHaveBeenCalledWith(user);
  });

  it('denies registered customers and customers saved before roles existed', async () => {
    loadUser.mockResolvedValueOnce({ roles: ['Registered'] });
    await expect(policy.granted(user, Permission.ManageSettings)).resolves.toBe(
      false,
    );

    loadUser.mockResolvedValueOnce({});
    await expect(policy.granted(user, Permission.ManageSettings)).resolves.toBe(
      false,
    );
  });

  it('lets a token that no longer matches an account fail with 401', async () => {
    loadUser.mockRejectedValue(new UnauthorizedException());

    await expect(
      policy.granted(user, Permission.ManageSettings),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
