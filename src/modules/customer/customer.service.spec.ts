import { DEFAULT_SUCCESS_MESSAGE } from '../../shared/constants/app.constants.js';
import { DeviceAssociationService } from '../mobile-api/device-association.service.js';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { RetryLaterException } from '../../common/exceptions/retry-later.exception.js';
import type { ClientInfo } from '../../common/interfaces/client-info.interface.js';
import { CustomerTokenService } from '../auth/customer-token.service.js';
import type { CustomerTokenClaims } from '../auth/interfaces/authenticated-customer.interface.js';
import { DirectoryService } from '../directory/directory.service.js';
import type { AddressChoices } from '../directory/interfaces/address-choices.interface.js';
import { EmailTemplate } from '../email/email-message.js';
import { EmailOutbox } from '../email/email-outbox.service.js';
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
  PASSWORD_REQUIRED_FOR_EMAIL_ERROR,
  WRONG_OLD_PASSWORD_MESSAGE,
  WRONG_PASSWORD_MESSAGE,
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
/** Sign-in stays locked for another 61 seconds. */
const lockedUntil = new Date(now.getTime() + 61_000);
/** An attempt `reserveLoginAttempt` took, for Jane with her password hash. */
const reserved = (change: object = {}) => ({
  status: 'reserved',
  customer: { ...jane, passwordHash: 'stored-hash', ...change },
});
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

const devices = {
  signedIn: vi.fn(),
  signedOut: vi.fn(),
  signedOutEverywhere: vi.fn(),
};

describe('CustomerService', () => {
  let service: CustomerService;
  const repository = {
    create: vi.fn(),
    reserveLoginAttempt: vi.fn(),
    resetFailedLogins: vi.fn(),
    findByCustomerId: vi.fn(),
    updateProfile: vi.fn(),
    findTakenContactField: vi.fn(),
    setPassword: vi.fn(),
  };
  const tokens = { sign: vi.fn(), revoke: vi.fn() };
  const outbox = {
    store: { name: 'Rs Stationers', websiteUrl: 'https://rs.example' },
    queue: vi.fn(),
  };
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
        { provide: DeviceAssociationService, useValue: devices },
        { provide: EmailOutbox, useValue: outbox },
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
        Message: DEFAULT_SUCCESS_MESSAGE,
        ErrorList: [''],
      });
    });
  });

  describe('login', () => {
    beforeEach(() => {
      repository.reserveLoginAttempt.mockResolvedValue(reserved());
    });

    it('signs the customer in with the right password, clearing the count', async () => {
      const result = await service.login(
        loginForm({ Email: ' JANE@example.com ' }),
        undefined,
        now,
      );

      expect(repository.reserveLoginAttempt).toHaveBeenCalledWith(
        { email: 'jane@example.com' },
        now,
      );
      expect(passwords.verify).toHaveBeenCalledWith('secret1', 'stored-hash');
      expect(repository.resetFailedLogins).toHaveBeenCalledWith(7);
      expect(tokens.sign).toHaveBeenCalledWith(7, 0);
      expect(result).toEqual({
        Data: { CustomerInfo: janeInfo, Token: 'signed-token' },
        Message: DEFAULT_SUCCESS_MESSAGE,
        ErrorList: [''],
      });
    });

    it("signs the token with the customer's token version", async () => {
      repository.reserveLoginAttempt.mockResolvedValue(
        reserved({ tokenVersion: 4 }),
      );

      await service.login(loginForm(), undefined, now);
      expect(tokens.sign).toHaveBeenCalledWith(7, 4);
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

    it('rejects a wrong password, which the attempt taken already counted', async () => {
      passwords.verify.mockResolvedValue(false);

      const result = service.login(loginForm(), undefined, now);
      await expect(result).rejects.toBeInstanceOf(UnauthorizedException);
      await expect(result).rejects.toMatchObject({
        message: 'Invalid email or password',
      });
      expect(repository.reserveLoginAttempt).toHaveBeenCalledTimes(1);
      expect(repository.resetFailedLogins).not.toHaveBeenCalled();
      expect(tokens.sign).not.toHaveBeenCalled();
    });

    it('answers an unknown email like a wrong password, after a dummy check', async () => {
      repository.reserveLoginAttempt.mockResolvedValue({ status: 'unknown' });

      const result = service.login(loginForm(), undefined, now);
      await expect(result).rejects.toBeInstanceOf(UnauthorizedException);
      await expect(result).rejects.toMatchObject({
        message: 'Invalid email or password',
      });
      expect(passwords.verifyDummy).toHaveBeenCalledWith('secret1');
      expect(passwords.verify).not.toHaveBeenCalled();
    });

    it('refuses while sign-in is locked, saying when to retry, after a dummy check', async () => {
      repository.reserveLoginAttempt.mockResolvedValue({
        status: 'locked',
        lockedUntil,
      });

      const result = service.login(loginForm(), undefined, now);
      await expect(result).rejects.toBeInstanceOf(RetryLaterException);
      await expect(result).rejects.toMatchObject({
        status: 429,
        retryAfterSeconds: 61,
      });
      expect(passwords.verifyDummy).toHaveBeenCalledWith('secret1');
      expect(passwords.verify).not.toHaveBeenCalled();
    });

    it('refuses a deactivated account, but only with the right password', async () => {
      repository.reserveLoginAttempt.mockResolvedValue(
        reserved({ active: false }),
      );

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
      expect(repository.reserveLoginAttempt).not.toHaveBeenCalled();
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
      expect(repository.reserveLoginAttempt).not.toHaveBeenCalled();
    });
  });

  describe('getRegister', () => {
    it('returns the empty registration form with a Password field', async () => {
      const { Email, ...rest } = toCustomerInfoDto(null, choices);
      const result = await service.getRegister();

      expect(result).toEqual({
        Data: { Email, Password: null, ...rest },
        Message: DEFAULT_SUCCESS_MESSAGE,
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
      expect(tokens.sign).toHaveBeenCalledWith(7, 0);
      expect(result).toEqual({
        Data: { CustomerInfo: janeInfo, Token: 'signed-token' },
        Message: DEFAULT_SUCCESS_MESSAGE,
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

    it('rejects an empty form, listing every required field', async () => {
      const result = service.register({
        Data: { ...toCustomerInfoDto(null, choices), Password: 'secret1' },
      });

      await expect(result).rejects.toBeInstanceOf(BadRequestException);
      await expect(result).rejects.toMatchObject({
        response: {
          errors: [
            'Data.Email is required',
            'Data.FirstName is required',
            'Data.LastName is required',
            'Data.Phone is required',
          ],
        },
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
        Message: DEFAULT_SUCCESS_MESSAGE,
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
      [
        'the token was signed before the token version went up',
        () =>
          repository.findByCustomerId.mockResolvedValue({
            ...jane,
            tokenVersion: 1,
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

  it("accepts a token signed with the customer's token version", async () => {
    repository.findByCustomerId.mockResolvedValue({ ...jane, tokenVersion: 2 });

    await expect(service.getInfo({ ...session, pv: 2 })).resolves.toMatchObject(
      { Data: janeInfo },
    );
    await expect(service.getInfo({ ...session, pv: 1 })).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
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
      expect(repository.updateProfile).toHaveBeenCalledWith(7, updated, {
        emailChanged: false,
      });
      // Without an email change, no password is asked for or checked.
      expect(repository.reserveLoginAttempt).not.toHaveBeenCalled();
      expect(outbox.queue).not.toHaveBeenCalled();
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
      repository.findTakenContactField.mockResolvedValue('phone');

      await expect(
        service.updateInfo(session, { Data: janeInfo }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(repository.updateProfile).not.toHaveBeenCalled();
    });

    describe('changing the email', () => {
      const moved = { ...janeProfile, email: 'jane.doe@example.com' };
      const form = (Password?: string | null) => ({
        Data: { ...toCustomerInfoDto(moved, choices), Password },
      });

      beforeEach(() => {
        repository.reserveLoginAttempt.mockResolvedValue(reserved());
        repository.updateProfile.mockResolvedValue({ ...jane, ...moved });
        outbox.queue.mockResolvedValue(undefined);
      });

      it('takes the current password, saves, and tells the old address', async () => {
        const result = await service.updateInfo(session, form('secret1'), now);

        expect(repository.reserveLoginAttempt).toHaveBeenCalledWith(
          { customerId: 7 },
          now,
        );
        expect(passwords.verify).toHaveBeenCalledWith('secret1', 'stored-hash');
        expect(repository.updateProfile).toHaveBeenCalledWith(7, moved, {
          emailChanged: true,
        });
        expect(outbox.queue).toHaveBeenCalledWith(
          [
            expect.objectContaining({
              template: EmailTemplate.EmailChanged,
              to: 'jane@example.com',
              customerId: 7,
            }),
          ],
          now,
        );
        expect(result).toEqual({
          Data: toCustomerInfoDto(moved, choices),
          Message: CUSTOMER_INFO_UPDATED_MESSAGE,
          ErrorList: [''],
        });
      });

      it('needs no password when only the case or spaces differ', async () => {
        await service.updateInfo(
          session,
          { Data: { ...janeInfo, Email: ' JANE@Example.com ' } },
          now,
        );
        expect(repository.reserveLoginAttempt).not.toHaveBeenCalled();
        expect(repository.updateProfile).toHaveBeenCalledWith(7, janeProfile, {
          emailChanged: false,
        });
      });

      it.each([undefined, null, ''])(
        'asks for the password when it is missing (%j)',
        async (Password) => {
          const result = service.updateInfo(session, form(Password), now);

          await expect(result).rejects.toBeInstanceOf(BadRequestException);
          await expect(result).rejects.toMatchObject({
            response: { errors: [PASSWORD_REQUIRED_FOR_EMAIL_ERROR] },
          });
          expect(repository.reserveLoginAttempt).not.toHaveBeenCalled();
          expect(repository.updateProfile).not.toHaveBeenCalled();
        },
      );

      it('rejects a wrong password, counted as a failed sign-in, before telling whether the email is taken', async () => {
        passwords.verify.mockResolvedValue(false);
        repository.findTakenContactField.mockResolvedValue('email');

        const result = service.updateInfo(session, form('wrong-one'), now);
        await expect(result).rejects.toBeInstanceOf(BadRequestException);
        await expect(result).rejects.toMatchObject({
          message: WRONG_PASSWORD_MESSAGE,
          response: {
            errors: ['Data.Password does not match your current password'],
          },
        });
        expect(repository.reserveLoginAttempt).toHaveBeenCalledTimes(1);
        expect(repository.findTakenContactField).not.toHaveBeenCalled();
        expect(repository.updateProfile).not.toHaveBeenCalled();
        expect(outbox.queue).not.toHaveBeenCalled();
      });

      it('refuses while sign-in is locked, without checking the password', async () => {
        repository.reserveLoginAttempt.mockResolvedValue({
          status: 'locked',
          lockedUntil,
        });

        await expect(
          service.updateInfo(session, form('secret1'), now),
        ).rejects.toBeInstanceOf(RetryLaterException);
        expect(passwords.verify).not.toHaveBeenCalled();
      });

      it('keeps the change when the notice cannot be queued', async () => {
        vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
        outbox.queue.mockRejectedValue(new Error('connection lost'));

        await expect(
          service.updateInfo(session, form('secret1'), now),
        ).resolves.toMatchObject({ Message: CUSTOMER_INFO_UPDATED_MESSAGE });
        expect(repository.updateProfile).toHaveBeenCalledTimes(1);
      });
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
      repository.reserveLoginAttempt.mockResolvedValue(reserved());
      repository.setPassword.mockResolvedValue(1);
    });

    it('saves the new password and returns a token of the new token version', async () => {
      const result = await service.changePassword(session, change(), now);

      expect(repository.reserveLoginAttempt).toHaveBeenCalledWith(
        { customerId: 7 },
        now,
      );
      expect(passwords.verify).toHaveBeenCalledWith('secret1', 'stored-hash');
      expect(passwords.hash).toHaveBeenCalledWith('n3w-secret');
      expect(repository.setPassword).toHaveBeenCalledWith(7, 'hashed', now);
      // The new version signs out every other token, the one sent included.
      expect(tokens.sign).toHaveBeenCalledWith(7, 1);
      expect(tokens.revoke).not.toHaveBeenCalled();
      expect(result).toEqual({
        Data: { Token: 'signed-token' },
        Message: PASSWORD_CHANGED_MESSAGE,
        ErrorList: [''],
      });
    });

    it('rejects a wrong old password, counted as a failed sign-in', async () => {
      passwords.verify.mockResolvedValue(false);

      const result = service.changePassword(session, change(), now);
      await expect(result).rejects.toBeInstanceOf(BadRequestException);
      await expect(result).rejects.toMatchObject({
        message: WRONG_OLD_PASSWORD_MESSAGE,
      });
      expect(repository.reserveLoginAttempt).toHaveBeenCalledTimes(1);
      expect(repository.setPassword).not.toHaveBeenCalled();
    });

    it('refuses while sign-in is locked, without checking the password', async () => {
      repository.reserveLoginAttempt.mockResolvedValue({
        status: 'locked',
        lockedUntil,
      });

      const result = service.changePassword(session, change(), now);
      await expect(result).rejects.toBeInstanceOf(RetryLaterException);
      await expect(result).rejects.toMatchObject({ status: 429 });
      expect(passwords.verify).not.toHaveBeenCalled();
    });

    it('requires the new password to be confirmed and to differ from the old one', async () => {
      const result = service.changePassword(
        session,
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
      expect(repository.reserveLoginAttempt).not.toHaveBeenCalled();
    });

    it('throws 401 for a stale token, before checking anything', async () => {
      await expect(
        service.changePassword(
          { ...session, iat: createdAtSeconds - 1 },
          change(),
          now,
        ),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(passwords.verify).not.toHaveBeenCalled();
    });

    it('throws 401 when the account is gone by the time the password is checked', async () => {
      repository.reserveLoginAttempt.mockResolvedValue({ status: 'unknown' });

      await expect(
        service.changePassword(session, change(), now),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      repository.reserveLoginAttempt.mockResolvedValue(reserved());
      repository.setPassword.mockResolvedValue(null);
      await expect(
        service.changePassword(session, change(), now),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });

  describe('logout', () => {
    it('revokes the token and returns the logout result without Data', async () => {
      const result = await service.logout(' the-token ');

      expect(tokens.revoke).toHaveBeenCalledWith('the-token');
      expect(result).toEqual({
        Message: DEFAULT_SUCCESS_MESSAGE,
        ErrorList: [''],
      });
      expect(result).not.toHaveProperty('Data');
    });

    it.each([undefined, '', '   '])(
      'succeeds without a token (%j)',
      async (token) => {
        await expect(service.logout(token)).resolves.toEqual({
          Message: DEFAULT_SUCCESS_MESSAGE,
          ErrorList: [''],
        });
        expect(tokens.revoke).not.toHaveBeenCalled();
      },
    );
  });
});
