import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { CustomerTokenService } from '../auth/customer-token.service.js';
import type { CustomerTokenClaims } from '../auth/interfaces/authenticated-customer.interface.js';
import { VALIDATION_ERROR_MESSAGE } from '../../shared/constants/app.constants.js';
import { validateCustomerProfile } from './customer-profile.validator.js';
import {
  CUSTOMER_INFO_UPDATED_MESSAGE,
  DEFAULT_CUSTOMER_LOGIN_FORM,
} from './customer.constants.js';
import { toCustomerInfoDto, toCustomerProfile } from './customer.mapper.js';
import {
  type CustomerContactField,
  CustomerRepository,
  DuplicateCustomerContactError,
} from './customer.repository.js';
import type {
  CustomerInfoRequestDto,
  CustomerInfoResponseDto,
} from './dto/customer-info-envelope.dto.js';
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
const INVALID_TOKEN_MESSAGE = 'Invalid or expired token';

@Injectable()
export class CustomerService {
  constructor(
    private readonly customers: CustomerRepository,
    private readonly tokens: CustomerTokenService,
    private readonly passwords: PasswordHasher,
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
   * Signs a customer in with email and password.
   * @throws BadRequestException for phone sign-in or a missing email/password.
   * @throws UnauthorizedException for unknown emails and wrong passwords alike.
   * @throws HttpException 429 while sign-in is locked after wrong passwords.
   */
  async login(
    request: CustomerLoginRequestDto,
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

    const customer = await this.customers.findForLogin(email);
    if (!customer?.passwordHash) {
      await this.passwords.verifyDummy(Password);
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }

    if (customer.lockedUntil && customer.lockedUntil > now) {
      throw new HttpException(
        'Too many failed sign-in attempts. Try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (!(await this.passwords.verify(Password, customer.passwordHash))) {
      await this.customers.recordFailedLogin(customer.customerId, now);
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }

    if (customer.failedLoginAttempts > 0 || customer.lockedUntil) {
      await this.customers.resetFailedLogins(customer.customerId);
    }

    return this.signedIn(customer);
  }

  /** Empty registration form in the mobile app's `Data` / `Message` / `ErrorList` envelope. */
  getRegister(): Promise<CustomerRegisterFormResponseDto> {
    const { Email, ...rest } = toCustomerInfoDto(null);
    const form: CustomerRegisterFormDto = { Email, Password: null, ...rest };
    return Promise.resolve({ Data: form, Message: '', ErrorList: [''] });
  }

  /**
   * Creates the customer and signs them in: returns the stored profile and a
   * customer token.
   * @throws BadRequestException when the profile breaks a business rule.
   * @throws ConflictException when the email or phone is already registered.
   */
  async register(
    request: CustomerRegisterRequestDto,
  ): Promise<CustomerLoginResponseDto> {
    const profile = this.validProfile(request.Data);
    await this.assertContactAvailable(profile);

    // The DTO has already rejected a missing or short password.
    const passwordHash = await this.passwords.hash(request.Data.Password ?? '');
    const customer = await this.withConflictHandling(() =>
      this.customers.create(profile, passwordHash),
    );

    return this.signedIn(customer);
  }

  /**
   * The signed-in customer's stored profile.
   * @throws UnauthorizedException when the token no longer matches an account.
   */
  async getInfo(
    session: CustomerTokenClaims,
  ): Promise<CustomerInfoResponseDto> {
    const customer = await this.loadSessionCustomer(session);
    return {
      Data: toCustomerInfoDto(customer),
      Message: '',
      ErrorList: [''],
    };
  }

  /**
   * Saves the signed-in customer's profile and returns what was stored.
   * @throws UnauthorizedException when the token no longer matches an account.
   * @throws BadRequestException when the profile breaks a business rule.
   * @throws ConflictException when the email or phone belongs to another customer.
   */
  async updateInfo(
    session: CustomerTokenClaims,
    request: CustomerInfoRequestDto,
  ): Promise<CustomerInfoResponseDto> {
    const { customerId } = await this.loadSessionCustomer(session);
    const profile = this.validProfile(request.Data);
    await this.assertContactAvailable(profile, customerId);

    const customer = await this.withConflictHandling(() =>
      this.customers.updateProfile(customerId, profile),
    );
    // Deleted between the two calls.
    if (!customer) throw new UnauthorizedException(INVALID_TOKEN_MESSAGE);

    return {
      Data: toCustomerInfoDto(customer),
      Message: CUSTOMER_INFO_UPDATED_MESSAGE,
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

  private async signedIn(
    customer: Customer,
  ): Promise<CustomerLoginResponseDto> {
    return {
      Data: {
        CustomerInfo: toCustomerInfoDto(customer),
        Token: await this.tokens.sign(customer.customerId),
      },
      Message: '',
      ErrorList: [''],
    };
  }

  /**
   * The customer the token belongs to. Rejects tokens of deleted customers,
   * and tokens issued before the account was created: those were issued for
   * an earlier account with the same `CustomerId` (e.g. after the id counter
   * was reset or a backup restored), so they must not read this one.
   */
  private async loadSessionCustomer(
    session: CustomerTokenClaims,
  ): Promise<Customer> {
    const customer = await this.customers.findByCustomerId(session.CustomerId);
    // `iat` has whole seconds, so compare whole seconds.
    const createdAtSeconds = customer
      ? Math.floor(new Date(customer.createdAt).getTime() / 1000)
      : Number.POSITIVE_INFINITY;

    if (
      !customer ||
      typeof session.iat !== 'number' ||
      session.iat < createdAtSeconds
    ) {
      throw new UnauthorizedException(INVALID_TOKEN_MESSAGE);
    }
    return customer;
  }

  /** The normalized profile, or a 400 listing every broken rule. */
  private validProfile(info: CustomerInfoRequestDto['Data']): CustomerProfile {
    const profile = toCustomerProfile(info);
    const errors = validateCustomerProfile(profile);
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
