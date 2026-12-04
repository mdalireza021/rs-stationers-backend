import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  UnauthorizedException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { ClientInfo } from '../../common/interfaces/client-info.interface.js';
import { CustomerTokenService } from '../auth/customer-token.service.js';
import type { CustomerTokenClaims } from '../auth/interfaces/authenticated-customer.interface.js';
import { DirectoryService } from '../directory/directory.service.js';
import type { AddressChoices } from '../directory/interfaces/address-choices.interface.js';
import { CartMigrationService } from '../shopping-cart/cart-migration.service.js';
import { CustomerSessionService } from './customer-session.service.js';
import {
  ACCOUNT_DEACTIVATED_MESSAGE,
  CUSTOMER_INFO_UPDATED_MESSAGE,
  PASSWORD_CHANGED_MESSAGE,
} from './customer.constants.js';
import { toCustomerInfoDto } from './customer.mapper.js';
import {
  CustomerRepository,
  DuplicateCustomerContactError,
} from './customer.repository.js';
import {
  CustomerService,
  WRONG_OLD_PASSWORD_MESSAGE,
} from './customer.service.js';
import type { CustomerLoginFormDto } from './dto/customer-login-form.dto.js';
import type { CustomerProfile } from './interfaces/customer-profile.interface.js';
import { PasswordHasher } from './password-hasher.js';

const janeProfile: CustomerProfile = {
  email: 'jane@example.com',
  gender: 'F',
  firstName: 'Jane',
  lastName: 'Doe',
  dateOfBirth: null,
  streetAddress: 'House 12',
  zipPostalCode: '1216',
  area: 'Mirpur 10',
  districtId: null,
  cityId: null,
  phone: '+8801700000000',
  newsletter: true,
};
/** The directory's choices: Jane has no district, so no cities. */
const choices: AddressChoices = {
  districts: [{ id: 14, name: 'Dhaka' }],
  cities: [],
};
const janeInfo = toCustomerInfoDto(janeProfile, choices);
const createdAt = new Date('2026-12-01T10:00:00.700Z');
const createdAtSeconds = Math.floor(createdAt.getTime() / 1000);
const jane = {
  ...janeProfile,
  customerId: 7,
  createdAt,
  updatedAt: createdAt,
  failedLoginAttempts: 0,
  lockedUntil: null,
};
const session: CustomerTokenClaims = {
  CustomerId: 7,
  exp: createdAtSeconds + 3600,
  iat: createdAtSeconds,
};
const now = new Date('2026-12-04T12:00:00Z');
const client: ClientInfo = {
  deviceId: 'device-1',
  userAgent: null,
  isMobileApp: false,
};
const guestOwner = {
  key: 'guest:device-1',
  customerId: null,
  deviceId: 'device-1',
};
const customerOwner = {
  key: 'customer:7',
  customerId: 7,
  deviceId: 'device-1',
};

const loginForm = (change: Partial<CustomerLoginFormDto> = {}) => ({
  Data: {
    Phone: null,
    Otp: null,
    ChoosenEmail: null,
    Email: 'jane@example.com',
    PhoneEnabled: false,
    Password: 'secret1',
    RememberMe: false,
    ...change,
  },
});

describe('CustomerService', () => {
  let service: CustomerService;
  const repository = {
    create: vi.fn(),
    findForLogin: vi.fn(),
    recordFailedLogin: vi.fn(),
    resetFailedLogins: vi.fn(),
    findByCustomerId: vi.fn(),
    updateProfile: vi.fn(),
    findTakenContactField: vi.fn(),
    findWithPassword: vi.fn(),
    setPassword: vi.fn(),
  };
  const tokens = { sign: vi.fn(), revoke: vi.fn() };
  const directory = { addressChoices: vi.fn() };
  const cartMigration = { migrate: vi.fn() };
  const passwords = {
    hash: vi.fn(),
    verify: vi.fn(),
    verifyDummy: vi.fn(),
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    repository.findTakenContactField.mockResolvedValue(null);
    repository.findByCustomerId.mockResolvedValue(jane);
    tokens.sign.mockResolvedValue('signed-token');
    tokens.revoke.mockResolvedValue(true);
    passwords.hash.mockResolvedValue('hashed');
    passwords.verify.mockResolvedValue(true);
    passwords.verifyDummy.mockResolvedValue(false);
    directory.addressChoices.mockResolvedValue(choices);
    cartMigration.migrate.mockResolvedValue(0);

    const moduleRef = await Test.createTestingModule({
      providers: [
        CustomerService,
        { provide: CustomerRepository, useValue: repository },
        { provide: CustomerTokenService, useValue: tokens },
        { provide: PasswordHasher, useValue: passwords },
        { provide: DirectoryService, useValue: directory },
        { provide: CartMigrationService, useValue: cartMigration },
        CustomerSessionService,
      ],
    }).compile();

    service = moduleRef.get(CustomerService);
  });

  describe('getLogin', () => {
    it('returns the login form defaults', async () => {
      await expect(service.getLogin()).resolves.toEqual({
        Data: {
          Phone: null,
          Otp: null,
          ChoosenEmail: null,
          Email: null,
          PhoneEnabled: false,
          Password: null,
          RememberMe: false,
        },
        Message: '',
        ErrorList: [''],
      });
    });
  });

  describe('login', () => {
    beforeEach(() => {
      repository.findForLogin.mockResolvedValue({
        ...jane,
        passwordHash: 'stored-hash',
      });
    });

    it('signs the customer in with the right password', async () => {
      const result = await service.login(
        loginForm({ Email: ' JANE@example.com ' }),
        undefined,
        now,
      );

      expect(repository.findForLogin).toHaveBeenCalledWith('jane@example.com');
      expect(passwords.verify).toHaveBeenCalledWith('secret1', 'stored-hash');
      expect(tokens.sign).toHaveBeenCalledWith(7);
      expect(repository.resetFailedLogins).not.toHaveBeenCalled();
      expect(result).toEqual({
        Data: { CustomerInfo: janeInfo, Token: 'signed-token' },
        Message: '',
        ErrorList: [''],
      });
    });

    it("moves the device's guest cart into the customer's cart", async () => {
      await service.login(loginForm(), client, now);

      expect(cartMigration.migrate).toHaveBeenCalledWith(
        guestOwner,
        customerOwner,
      );
    });

    it('signs in even when the guest cart cannot be moved', async () => {
      cartMigration.migrate.mockRejectedValue(new Error('connection lost'));

      await expect(
        service.login(loginForm(), client, now),
      ).resolves.toMatchObject({ Data: { Token: 'signed-token' } });
    });

    it('moves no cart without a device or after a failed sign-in', async () => {
      await service.login(loginForm(), undefined, now);
      passwords.verify.mockResolvedValue(false);
      await expect(
        service.login(loginForm(), client, now),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      expect(cartMigration.migrate).not.toHaveBeenCalled();
    });

    it('clears earlier failed attempts on success', async () => {
      repository.findForLogin.mockResolvedValue({
        ...jane,
        passwordHash: 'stored-hash',
        failedLoginAttempts: 3,
      });

      await service.login(loginForm(), undefined, now);
      expect(repository.resetFailedLogins).toHaveBeenCalledWith(7);
    });

    it('rejects a wrong password and counts the failure', async () => {
      passwords.verify.mockResolvedValue(false);

      const result = service.login(loginForm(), undefined, now);
      await expect(result).rejects.toBeInstanceOf(UnauthorizedException);
      await expect(result).rejects.toMatchObject({
        message: 'Invalid email or password',
      });
      expect(repository.recordFailedLogin).toHaveBeenCalledWith(7, now);
      expect(tokens.sign).not.toHaveBeenCalled();
    });

    it('answers an unknown email like a wrong password, after a dummy check', async () => {
      repository.findForLogin.mockResolvedValue(null);

      const result = service.login(loginForm(), undefined, now);
      await expect(result).rejects.toBeInstanceOf(UnauthorizedException);
      await expect(result).rejects.toMatchObject({
        message: 'Invalid email or password',
      });
      expect(passwords.verifyDummy).toHaveBeenCalledWith('secret1');
      expect(repository.recordFailedLogin).not.toHaveBeenCalled();
    });

    it('refuses while sign-in is locked, without checking the password', async () => {
      repository.findForLogin.mockResolvedValue({
        ...jane,
        passwordHash: 'stored-hash',
        lockedUntil: new Date(now.getTime() + 60_000),
      });

      const result = service.login(loginForm(), undefined, now);
      await expect(result).rejects.toBeInstanceOf(HttpException);
      await expect(result).rejects.toMatchObject({ status: 429 });
      expect(passwords.verify).not.toHaveBeenCalled();
    });

    it('allows sign-in once the lock has expired', async () => {
      repository.findForLogin.mockResolvedValue({
        ...jane,
        passwordHash: 'stored-hash',
        lockedUntil: new Date(now.getTime() - 1),
      });

      await expect(
        service.login(loginForm(), undefined, now),
      ).resolves.toMatchObject({
        Data: { Token: 'signed-token' },
      });
      expect(repository.resetFailedLogins).toHaveBeenCalledWith(7);
    });

    it('refuses a deactivated account, but only with the right password', async () => {
      repository.findForLogin.mockResolvedValue({
        ...jane,
        passwordHash: 'stored-hash',
        active: false,
      });

      const result = service.login(loginForm(), client, now);
      await expect(result).rejects.toBeInstanceOf(ForbiddenException);
      await expect(result).rejects.toMatchObject({
        message: ACCOUNT_DEACTIVATED_MESSAGE,
      });
      expect(tokens.sign).not.toHaveBeenCalled();
      expect(cartMigration.migrate).not.toHaveBeenCalled();

      passwords.verify.mockResolvedValue(false);
      await expect(
        service.login(loginForm(), client, now),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('rejects phone sign-in', async () => {
      const result = service.login(
        loginForm({ PhoneEnabled: true }),
        undefined,
        now,
      );

      await expect(result).rejects.toBeInstanceOf(BadRequestException);
      await expect(result).rejects.toMatchObject({
        message: 'Phone sign-in is not available',
      });
      expect(repository.findForLogin).not.toHaveBeenCalled();
    });

    it('requires an email and a password', async () => {
      const result = service.login(
        loginForm({ Email: '  ', Password: null }),
        undefined,
        now,
      );

      await expect(result).rejects.toBeInstanceOf(BadRequestException);
      await expect(result).rejects.toMatchObject({
        response: {
          errors: ['Data.Email is required', 'Data.Password is required'],
        },
      });
      expect(repository.findForLogin).not.toHaveBeenCalled();
    });
  });

  describe('getRegister', () => {
    it('returns the empty registration form with a Password field', async () => {
      const { Email, ...rest } = toCustomerInfoDto(null, choices);
      const result = await service.getRegister();

      expect(result).toEqual({
        Data: { Email, Password: null, ...rest },
        Message: '',
        ErrorList: [''],
      });
      expect(Object.keys(result.Data ?? {}).slice(0, 2)).toEqual([
        'Email',
        'Password',
      ]);
    });
  });

  describe('register', () => {
    it('saves the normalized profile and password hash, and signs in', async () => {
      repository.create.mockResolvedValue(jane);

      const result = await service.register({
        Data: { ...janeInfo, Email: ' JANE@example.com ', Password: 'secret1' },
      });

      expect(passwords.hash).toHaveBeenCalledWith('secret1');
      expect(repository.create).toHaveBeenCalledWith(janeProfile, 'hashed');
      expect(tokens.sign).toHaveBeenCalledWith(7);
      expect(result).toEqual({
        Data: { CustomerInfo: janeInfo, Token: 'signed-token' },
        Message: '',
        ErrorList: [''],
      });
    });

    it("moves the device's guest cart into the new account", async () => {
      repository.create.mockResolvedValue(jane);

      await service.register(
        { Data: { ...janeInfo, Password: 'secret1' } },
        client,
      );
      expect(cartMigration.migrate).toHaveBeenCalledWith(
        guestOwner,
        customerOwner,
      );
    });

    it('rejects a form without an email', async () => {
      const result = service.register({
        Data: { ...toCustomerInfoDto(null, choices), Password: 'secret1' },
      });

      await expect(result).rejects.toBeInstanceOf(BadRequestException);
      await expect(result).rejects.toMatchObject({
        response: { errors: ['Data.Email is required'] },
      });
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('rejects an email or phone that is already registered', async () => {
      repository.findTakenContactField.mockResolvedValue('phone');

      const result = service.register({
        Data: { ...janeInfo, Password: 'secret1' },
      });
      await expect(result).rejects.toBeInstanceOf(ConflictException);
      await expect(result).rejects.toMatchObject({
        message: 'Phone is already registered',
      });
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('turns a unique-index violation into a conflict', async () => {
      repository.create.mockRejectedValue(
        new DuplicateCustomerContactError('email'),
      );

      await expect(
        service.register({ Data: { ...janeInfo, Password: 'secret1' } }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('getInfo', () => {
    it("returns the customer's saved profile", async () => {
      await expect(service.getInfo(session)).resolves.toEqual({
        Data: janeInfo,
        Message: '',
        ErrorList: [''],
      });
      expect(repository.findByCustomerId).toHaveBeenCalledWith(7);
    });

    it("lists the cities of the customer's district", async () => {
      repository.findByCustomerId.mockResolvedValue({
        ...jane,
        districtId: 14,
      });

      await service.getInfo(session);

      expect(directory.addressChoices).toHaveBeenCalledWith(14);
    });

    it.each<[string, () => void]>([
      [
        'the customer no longer exists',
        () => repository.findByCustomerId.mockResolvedValue(null),
      ],
      [
        'the token has no iat',
        () => {
          session.iat = undefined;
        },
      ],
      [
        'the token was issued before the account was created',
        () => {
          session.iat = createdAtSeconds - 1;
        },
      ],
      [
        'the account was deactivated',
        () =>
          repository.findByCustomerId.mockResolvedValue({
            ...jane,
            active: false,
          }),
      ],
      [
        'the token was issued before the password was last changed',
        () =>
          repository.findByCustomerId.mockResolvedValue({
            ...jane,
            passwordChangedAt: new Date((createdAtSeconds + 1) * 1000 + 300),
          }),
      ],
    ])('throws 401 when %s', async (_case, arrange) => {
      const original = session.iat;
      arrange();
      try {
        await expect(service.getInfo(session)).rejects.toBeInstanceOf(
          UnauthorizedException,
        );
      } finally {
        session.iat = original;
      }
    });
  });

  it('accepts a token issued in the second of the last password change or later', async () => {
    repository.findByCustomerId.mockResolvedValue({
      ...jane,
      passwordChangedAt: new Date(createdAtSeconds * 1000 + 900),
      active: true,
    });

    await expect(service.getInfo(session)).resolves.toMatchObject({
      Data: janeInfo,
    });
  });

  describe('updateInfo', () => {
    it('saves the profile and returns what was stored', async () => {
      const updated = { ...janeProfile, firstName: 'Janet' };
      repository.updateProfile.mockResolvedValue({ ...jane, ...updated });

      const result = await service.updateInfo(session, {
        Data: toCustomerInfoDto(updated, choices),
      });

      expect(repository.findTakenContactField).toHaveBeenCalledWith(updated, 7);
      expect(repository.updateProfile).toHaveBeenCalledWith(7, updated);
      expect(result).toEqual({
        Data: toCustomerInfoDto(updated, choices),
        Message: CUSTOMER_INFO_UPDATED_MESSAGE,
        ErrorList: [''],
      });
    });

    it('throws 401 for a stale token, before saving anything', async () => {
      await expect(
        service.updateInfo(
          { ...session, iat: createdAtSeconds - 1 },
          { Data: janeInfo },
        ),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(repository.updateProfile).not.toHaveBeenCalled();
    });

    it('throws 401 when the customer is deleted while saving', async () => {
      repository.updateProfile.mockResolvedValue(null);

      await expect(
        service.updateInfo(session, { Data: janeInfo }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('rejects an invalid profile', async () => {
      await expect(
        service.updateInfo(session, {
          Data: { ...janeInfo, Email: 'not-an-email' },
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repository.updateProfile).not.toHaveBeenCalled();
    });

    it("rejects another customer's email or phone", async () => {
      repository.findTakenContactField.mockResolvedValue('email');

      await expect(
        service.updateInfo(session, { Data: janeInfo }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(repository.updateProfile).not.toHaveBeenCalled();
    });
  });

  describe('changePassword', () => {
    const change = (
      Data: Partial<{
        OldPassword: string;
        NewPassword: string;
        ConfirmNewPassword: string;
      }> = {},
    ) => ({
      Data: {
        OldPassword: 'secret1',
        NewPassword: 'n3w-secret',
        ConfirmNewPassword: 'n3w-secret',
        ...Data,
      },
    });

    beforeEach(() => {
      repository.findWithPassword.mockResolvedValue({
        ...jane,
        passwordHash: 'stored-hash',
      });
      repository.setPassword.mockResolvedValue(true);
    });

    it('saves the new password, signs out the token used and returns a new one', async () => {
      const result = await service.changePassword(
        session,
        ' old-token ',
        change(),
        now,
      );

      expect(passwords.verify).toHaveBeenCalledWith('secret1', 'stored-hash');
      expect(passwords.hash).toHaveBeenCalledWith('n3w-secret');
      expect(repository.setPassword).toHaveBeenCalledWith(7, 'hashed', now);
      expect(tokens.revoke).toHaveBeenCalledWith('old-token');
      expect(tokens.sign).toHaveBeenCalledWith(7);
      expect(result).toEqual({
        Data: { Token: 'signed-token' },
        Message: PASSWORD_CHANGED_MESSAGE,
        ErrorList: [''],
      });
    });

    it('rejects a wrong old password and counts it as a failed sign-in', async () => {
      passwords.verify.mockResolvedValue(false);

      const result = service.changePassword(session, 'tok', change(), now);
      await expect(result).rejects.toBeInstanceOf(BadRequestException);
      await expect(result).rejects.toMatchObject({
        message: WRONG_OLD_PASSWORD_MESSAGE,
      });
      expect(repository.recordFailedLogin).toHaveBeenCalledWith(7, now);
      expect(repository.setPassword).not.toHaveBeenCalled();
      expect(tokens.revoke).not.toHaveBeenCalled();
    });

    it('refuses while sign-in is locked, without checking the password', async () => {
      repository.findWithPassword.mockResolvedValue({
        ...jane,
        passwordHash: 'stored-hash',
        lockedUntil: new Date(now.getTime() + 60_000),
      });

      const result = service.changePassword(session, 'tok', change(), now);
      await expect(result).rejects.toMatchObject({ status: 429 });
      expect(passwords.verify).not.toHaveBeenCalled();
    });

    it('requires the new password to be confirmed and to differ from the old one', async () => {
      const result = service.changePassword(
        session,
        'tok',
        change({ NewPassword: 'secret1', ConfirmNewPassword: 'other' }),
        now,
      );

      await expect(result).rejects.toMatchObject({
        response: {
          errors: [
            'Data.ConfirmNewPassword must match Data.NewPassword',
            'Data.NewPassword must differ from Data.OldPassword',
          ],
        },
      });
      expect(repository.findWithPassword).not.toHaveBeenCalled();
    });

    it('throws 401 for a stale token, before checking anything', async () => {
      await expect(
        service.changePassword(
          { ...session, iat: createdAtSeconds - 1 },
          'tok',
          change(),
          now,
        ),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(passwords.verify).not.toHaveBeenCalled();
    });
  });

  describe('logout', () => {
    it('revokes the token and returns the logout result without Data', async () => {
      const result = await service.logout(' the-token ');

      expect(tokens.revoke).toHaveBeenCalledWith('the-token');
      expect(result).toEqual({ Message: '', ErrorList: [''] });
      expect(result).not.toHaveProperty('Data');
    });

    it.each([undefined, '', '   '])(
      'succeeds without a token (%j)',
      async (token) => {
        await expect(service.logout(token)).resolves.toEqual({
          Message: '',
          ErrorList: [''],
        });
        expect(tokens.revoke).not.toHaveBeenCalled();
      },
    );
  });
});
