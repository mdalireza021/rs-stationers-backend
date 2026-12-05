import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { RetryLaterException } from '../../common/exceptions/retry-later.exception.js';
import { CustomerTokenService } from '../auth/customer-token.service.js';
import type { CustomerTokenClaims } from '../auth/interfaces/authenticated-customer.interface.js';
import type { ClientInfo } from '../../common/interfaces/client-info.interface.js';
import { redactCredentials } from '../../common/utils/redact.util.js';
import { VALIDATION_ERROR_MESSAGE } from '../../shared/constants/app.constants.js';
import { CartMigrationService } from '../shopping-cart/cart-migration.service.js';
import { cartOwner } from '../shopping-cart/cart-owner.js';
import { DirectoryService } from '../directory/directory.service.js';
import { EmailOutbox } from '../email/email-outbox.service.js';
import { validateCustomerProfile } from './customer-profile.validator.js';
import {
  CustomerSessionService,
  INVALID_TOKEN_MESSAGE,
} from './customer-session.service.js';
import {
  ACCOUNT_DEACTIVATED_MESSAGE,
  CUSTOMER_INFO_UPDATED_MESSAGE,
  DEFAULT_CUSTOMER_LOGIN_FORM,
  PASSWORD_CHANGED_MESSAGE,
} from './customer.constants.js';
import { toCustomerInfoDto, toCustomerProfile } from './customer.mapper.js';
import { emailChangedEmail } from './email-changed-email.js';
import {
  type CustomerContactField,
  CustomerRepository,
  DuplicateCustomerContactError,
} from './customer.repository.js';
import type {
  CustomerInfoRequestDto,
  CustomerInfoResponseDto,
} from './dto/customer-info-envelope.dto.js';
import type {
  CustomerChangePasswordRequestDto,
  CustomerChangePasswordResponseDto,
} from './dto/customer-change-password.dto.js';
import type { CustomerInfoDto } from './dto/customer-info.dto.js';
import type { CustomerLoginFormResponseDto } from './dto/customer-login-form.dto.js';
import type { CustomerLoginRequestDto } from './dto/customer-login-request.dto.js';
import type { CustomerLoginResponseDto } from './dto/customer-login-response.dto.js';
import type { CustomerLogoutResponseDto } from './dto/customer-logout-response.dto.js';
import type {
  CustomerRegisterFormDto,
  CustomerRegisterFormResponseDto,
  CustomerRegisterRequestDto,
} from './dto/customer-register.dto.js';
import type { CustomerProfile } from './interfaces/customer-profile.interface.js';
import { PasswordHasher } from './password-hasher.js';
import type { Customer } from './schemas/customer.schema.js';

const CONTACT_FIELD_LABELS: Record<CustomerContactField, string> = {
  email: 'Email',
  phone: 'Phone',
};
const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password';
const LOCKED_OUT_MESSAGE = 'Too many failed sign-in attempts. Try again later.';
export const WRONG_OLD_PASSWORD_MESSAGE = 'The old password is incorrect';
export const WRONG_PASSWORD_MESSAGE = 'The password is incorrect';
export const PASSWORD_REQUIRED_FOR_EMAIL_ERROR =
  'Data.Password is required to change the email';

@Injectable()
export class CustomerService {
  private readonly logger = new Logger(CustomerService.name);

  constructor(
    private readonly customers: CustomerRepository,
    private readonly tokens: CustomerTokenService,
    private readonly passwords: PasswordHasher,
    private readonly sessions: CustomerSessionService,
    private readonly directory: DirectoryService,
    private readonly cartMigration: CartMigrationService,
    private readonly outbox: EmailOutbox,
  ) {}

  /** Login form defaults in the mobile app's `Data` / `Message` / `ErrorList` envelope. */
  getLogin(): Promise<CustomerLoginFormResponseDto> {
    return Promise.resolve({
      Data: structuredClone(DEFAULT_CUSTOMER_LOGIN_FORM),
      Message: '',
      ErrorList: [''],
    });
  }

  /**
   * Signs a customer in with email and password, and moves the cart the
   * device built as a guest into the customer's cart. Each attempt is
   * counted before the password is checked, so attempts sent together
   * cannot get past the lockout.
   * @throws BadRequestException for phone sign-in or a missing email/password.
   * @throws UnauthorizedException for unknown emails and wrong passwords alike.
   * @throws RetryLaterException (429, with `Retry-After`) while sign-in is
   * locked after wrong passwords.
   * @throws ForbiddenException when an administrator deactivated the account
   * (only told to someone who knows the password).
   */
  async login(
    request: CustomerLoginRequestDto,
    client?: ClientInfo,
    now: Date = new Date(),
  ): Promise<CustomerLoginResponseDto> {
    const { Email, Password, PhoneEnabled } = request.Data;
    if (PhoneEnabled === true) {
      throw new BadRequestException({
        message: 'Phone sign-in is not available',
        errors: ['Sign in with your email and password'],
      });
    }

    const email = Email?.trim().toLowerCase() || null;
    const errors = [
      ...(email ? [] : ['Data.Email is required']),
      ...(Password ? [] : ['Data.Password is required']),
    ];
    if (!email || !Password) throw this.validationFailed(errors);

    const attempt = await this.customers.reserveLoginAttempt({ email }, now);
    const customer = attempt.status === 'reserved' ? attempt.customer : null;
    if (!customer?.passwordHash) {
      // As long as checking a password, so the answer's timing does not
      // tell whether the email is registered or locked.
      await this.passwords.verifyDummy(Password);
      if (attempt.status === 'locked') {
        throw lockedOut(attempt.lockedUntil, now);
      }
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }

    // The attempt was counted when it was taken.
    if (!(await this.passwords.verify(Password, customer.passwordHash))) {
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }
    await this.customers.resetFailedLogins(customer.customerId);

    if (customer.active === false) {
      throw new ForbiddenException({
        message: ACCOUNT_DEACTIVATED_MESSAGE,
        errors: ['Contact the store to reactivate your account'],
      });
    }

    await this.mergeGuestCart(client, customer.customerId);
    return this.signedIn(customer);
  }

  /** Empty registration form in the mobile app's `Data` / `Message` / `ErrorList` envelope. */
  async getRegister(): Promise<CustomerRegisterFormResponseDto> {
    const { Email, ...rest } = await this.infoDto(null);
    const form: CustomerRegisterFormDto = { Email, Password: null, ...rest };
    return { Data: form, Message: '', ErrorList: [''] };
  }

  /**
   * Creates the customer and signs them in: returns the stored profile and a
   * customer token. The cart the device built as a guest becomes theirs.
   * @throws BadRequestException when the profile breaks a business rule.
   * @throws ConflictException when the email or phone is already registered.
   */
  async register(
    request: CustomerRegisterRequestDto,
    client?: ClientInfo,
  ): Promise<CustomerLoginResponseDto> {
    const profile = await this.validProfile(request.Data);
    await this.assertContactAvailable(profile);

    // The DTO has already rejected a missing or short password.
    const passwordHash = await this.passwords.hash(request.Data.Password ?? '');
    const customer = await this.withConflictHandling(() =>
      this.customers.create(profile, passwordHash),
    );

    await this.mergeGuestCart(client, customer.customerId);
    return this.signedIn(customer);
  }

  /**
   * The signed-in customer's stored profile.
   * @throws UnauthorizedException when the token no longer matches an account.
   */
  async getInfo(
    session: CustomerTokenClaims,
  ): Promise<CustomerInfoResponseDto> {
    const customer = await this.sessions.load(session);
    return {
      Data: await this.infoDto(customer),
      Message: '',
      ErrorList: [''],
    };
  }

  /**
   * Saves the signed-in customer's profile and returns what was stored.
   * Changing the email, which the account signs in with, needs the current
   * password: a stolen token alone cannot take the account over. A pending
   * recovery link stops working, and the old address gets a notice.
   * @throws UnauthorizedException when the token no longer matches an account.
   * @throws BadRequestException when the profile breaks a business rule, or
   * the email changes without the right password.
   * @throws RetryLaterException (429) while sign-in is locked after wrong
   * passwords.
   * @throws ConflictException when the email or phone belongs to another customer.
   */
  async updateInfo(
    session: CustomerTokenClaims,
    request: CustomerInfoRequestDto,
    now: Date = new Date(),
  ): Promise<CustomerInfoResponseDto> {
    const current = await this.sessions.load(session);
    const { customerId } = current;
    const profile = await this.validProfile(request.Data);

    const emailChanged = profile.email !== current.email;
    if (emailChanged) {
      const password = request.Data.Password;
      if (!password) {
        throw this.validationFailed([PASSWORD_REQUIRED_FOR_EMAIL_ERROR]);
      }
      // Before the uniqueness check, so a token alone cannot test which
      // emails are registered.
      if (!(await this.checkPassword(customerId, password, now))) {
        throw new BadRequestException({
          message: WRONG_PASSWORD_MESSAGE,
          errors: ['Data.Password does not match your current password'],
        });
      }
    }
    await this.assertContactAvailable(profile, customerId);

    const customer = await this.withConflictHandling(() =>
      this.customers.updateProfile(customerId, profile, { emailChanged }),
    );
    // Deleted between the two calls.
    if (!customer) throw new UnauthorizedException(INVALID_TOKEN_MESSAGE);
    if (emailChanged && current.email) {
      await this.notifyEmailChanged(current, current.email, now);
    }

    return {
      Data: await this.infoDto(customer),
      Message: CUSTOMER_INFO_UPDATED_MESSAGE,
      ErrorList: [''],
    };
  }

  /**
   * Changes the signed-in customer's password, as nopCommerce's
   * `ChangePassword`. Every token issued before the change is rejected from
   * then on (the token version goes up), the one sent included, so other
   * devices are signed out; the response carries a new token for this
   * device. A wrong old password counts as a failed sign-in, so it cannot be
   * guessed with a stolen token.
   * @throws UnauthorizedException when the token no longer matches an account.
   * @throws BadRequestException when the new password is not confirmed, equals
   * the old one, or the old password is wrong.
   * @throws RetryLaterException (429) while sign-in is locked after wrong
   * passwords.
   */
  async changePassword(
    session: CustomerTokenClaims,
    request: CustomerChangePasswordRequestDto,
    now: Date = new Date(),
  ): Promise<CustomerChangePasswordResponseDto> {
    const { customerId } = await this.sessions.load(session);
    const { OldPassword, NewPassword, ConfirmNewPassword } = request.Data;
    const errors = [
      ...(NewPassword === ConfirmNewPassword
        ? []
        : ['Data.ConfirmNewPassword must match Data.NewPassword']),
      ...(NewPassword === OldPassword
        ? ['Data.NewPassword must differ from Data.OldPassword']
        : []),
    ];
    if (errors.length) throw this.validationFailed(errors);

    if (!(await this.checkPassword(customerId, OldPassword, now))) {
      throw new BadRequestException({
        message: WRONG_OLD_PASSWORD_MESSAGE,
        errors: ['Data.OldPassword does not match your current password'],
      });
    }

    const passwordHash = await this.passwords.hash(NewPassword);
    const tokenVersion = await this.customers.setPassword(
      customerId,
      passwordHash,
      now,
    );
    if (tokenVersion === null) {
      throw new UnauthorizedException(INVALID_TOKEN_MESSAGE);
    }

    return {
      Data: { Token: await this.tokens.sign(customerId, tokenVersion) },
      Message: PASSWORD_CHANGED_MESSAGE,
      ErrorList: [''],
    };
  }

  /**
   * Signs the token out: it is rejected from now on. Succeeds whatever the
   * token, so the app can always finish signing out, even with an expired
   * token, without one, or when signing out twice.
   */
  async logout(token: string | undefined): Promise<CustomerLogoutResponseDto> {
    const trimmed = token?.trim();
    if (trimmed) await this.tokens.revoke(trimmed);
    return { Message: '', ErrorList: [''] };
  }

  /**
   * Whether the signed-in customer's password is `password`. The check
   * counts as a sign-in attempt, so a stolen token cannot be used to guess
   * the password: a wrong one counts towards the lockout. A right one does
   * not lift the count; the caller's write does that.
   * @throws UnauthorizedException when the token no longer matches an account.
   * @throws RetryLaterException (429) while sign-in is locked.
   */
  private async checkPassword(
    customerId: number,
    password: string,
    now: Date,
  ): Promise<boolean> {
    const attempt = await this.customers.reserveLoginAttempt(
      { customerId },
      now,
    );
    if (attempt.status === 'unknown') {
      throw new UnauthorizedException(INVALID_TOKEN_MESSAGE);
    }
    if (attempt.status === 'locked') throw lockedOut(attempt.lockedUntil, now);
    const { passwordHash } = attempt.customer;
    return (
      !!passwordHash && (await this.passwords.verify(password, passwordHash))
    );
  }

  private async signedIn(
    customer: Customer,
  ): Promise<CustomerLoginResponseDto> {
    return {
      Data: {
        CustomerInfo: await this.infoDto(customer),
        Token: await this.tokens.sign(
          customer.customerId,
          customer.tokenVersion ?? 0,
        ),
      },
      Message: '',
      ErrorList: [''],
    };
  }

  /**
   * Tells the old address that the sign-in email changed. Best effort: the
   * change is saved, so a failure to queue the notice is only logged.
   */
  private async notifyEmailChanged(
    customer: Customer,
    previousEmail: string,
    now: Date,
  ): Promise<void> {
    try {
      await this.outbox.queue(
        [
          emailChangedEmail(
            { ...customer, previousEmail },
            this.outbox.store,
            now,
          ),
        ],
        now,
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Could not queue the email-changed notice for customer ${customer.customerId}: ${redactCredentials(reason)}`,
      );
    }
  }

  /**
   * Moves the device's guest cart and wishlist into the customer's. Best
   * effort: signing in never fails because of them, and lines not moved stay
   * with the guest for the next sign-in.
   */
  private async mergeGuestCart(
    client: ClientInfo | undefined,
    customerId: number,
  ): Promise<void> {
    if (!client?.deviceId) return;
    try {
      await this.cartMigration.migrate(
        cartOwner(null, client),
        cartOwner({ customerId }, client),
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Could not move the guest cart to customer ${customerId}: ${redactCredentials(reason)}`,
      );
    }
  }

  /** The profile form, with the district and city lists for its district. */
  private async infoDto(
    profile: CustomerProfile | null,
  ): Promise<CustomerInfoDto> {
    const choices = await this.directory.addressChoices(
      profile?.districtId ?? null,
    );
    return toCustomerInfoDto(profile, choices);
  }

  /** The normalized profile, or a 400 listing every broken rule. */
  private async validProfile(
    info: CustomerInfoRequestDto['Data'],
  ): Promise<CustomerProfile> {
    const profile = toCustomerProfile(info);
    const choices = await this.directory.addressChoices(profile.districtId);
    const errors = validateCustomerProfile(profile, choices);
    if (errors.length) throw this.validationFailed(errors);
    return profile;
  }

  private validationFailed(errors: string[]): BadRequestException {
    return new BadRequestException({
      message: VALIDATION_ERROR_MESSAGE,
      errors,
    });
  }

  private async assertContactAvailable(
    profile: CustomerProfile,
    exceptCustomerId?: number,
  ): Promise<void> {
    const taken = await this.customers.findTakenContactField(
      profile,
      exceptCustomerId,
    );
    if (taken) throw this.contactTaken(taken);
  }

  /** Maps a unique-index violation (a race the pre-check missed) to a 409. */
  private async withConflictHandling<T>(action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      if (error instanceof DuplicateCustomerContactError) {
        throw this.contactTaken(error.field);
      }
      throw error;
    }
  }

  private contactTaken(field: CustomerContactField): ConflictException {
    const label = CONTACT_FIELD_LABELS[field];
    return new ConflictException({
      message: `${label} is already registered`,
      errors: [`${label} is already registered to another customer`],
    });
  }
}

/** A 429 that says, in `Retry-After`, when sign-in opens again. */
function lockedOut(lockedUntil: Date, now: Date): RetryLaterException {
  return new RetryLaterException(
    LOCKED_OUT_MESSAGE,
    (lockedUntil.getTime() - now.getTime()) / 1000,
  );
}
