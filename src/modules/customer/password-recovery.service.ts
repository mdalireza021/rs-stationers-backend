import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  DEFAULT_SUCCESS_MESSAGE,
  VALIDATION_ERROR_MESSAGE,
} from '../../shared/constants/app.constants.js';
import { EmailOutbox } from '../email/email-outbox.service.js';
import { DeviceAssociationService } from '../mobile-api/device-association.service.js';
import {
  type CustomerKey,
  CustomerRepository,
  type PasswordRecoveryCustomer,
} from './customer.repository.js';
import type {
  CustomerPasswordRecoveryCheckResponseDto,
  CustomerPasswordRecoveryConfirmRequestDto,
  CustomerPasswordRecoveryRequestDto,
  CustomerPasswordRecoveryResponseDto,
} from './dto/customer-password-recovery.dto.js';
import { PasswordHasher } from './password-hasher.js';
import { passwordRecoveryEmail } from './password-recovery-email.js';

/** How long a password recovery link works. */
export const PASSWORD_RECOVERY_TOKEN_TTL_MS = 60 * 60 * 1000;
/** At most one recovery email per account in this time. */
export const PASSWORD_RECOVERY_COOLDOWN_MS = 2 * 60 * 1000;

/** The same answer whether or not the email belongs to an account. */
export const PASSWORD_RECOVERY_SENT_MESSAGE =
  'If an account uses this email, a link to reset its password is on its way';
export const PASSWORD_RECOVERED_MESSAGE = 'Your password has been changed';
export const INVALID_RECOVERY_LINK_MESSAGE =
  'The password recovery link is invalid or has expired';

/** 32 random bytes in base64url, as `newRecoveryToken` makes them. */
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** A new random token for a recovery link. */
export const newRecoveryToken = (): string =>
  randomBytes(32).toString('base64url');

/** What the database keeps of a token: its SHA-256. */
export const hashRecoveryToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

/**
 * Password recovery, as nopCommerce's: a single-use link by email that
 * sets a new password. Only the token's hash is stored, it expires, and
 * whether an email belongs to an account is never revealed.
 */
@Injectable()
export class PasswordRecoveryService {
  constructor(
    private readonly customers: CustomerRepository,
    private readonly passwords: PasswordHasher,
    private readonly outbox: EmailOutbox,
    private readonly devices: DeviceAssociationService,
  ) {}

  /**
   * Whether recovery links can be sent: email is set up, and the address of
   * the website that opens them is known.
   */
  get available(): boolean {
    return this.outbox.enabled && !!this.outbox.store.websiteUrl;
  }

  /**
   * Emails a recovery link to the account with this email, if there is an
   * active one and none was sent in the last few minutes. The answer is the
   * same either way.
   */
  async request(
    request: CustomerPasswordRecoveryRequestDto,
    now: Date = new Date(),
  ): Promise<CustomerPasswordRecoveryResponseDto> {
    if (!this.available) {
      throw new ServiceUnavailableException({
        message: 'Password recovery is not available',
        errors: ['Contact the store to reset your password'],
      });
    }
    await this.sendRecoveryLink(
      { email: request.Data.Email.trim().toLowerCase() },
      now,
    );
    return { Message: PASSWORD_RECOVERY_SENT_MESSAGE, ErrorList: [''] };
  }

  /**
   * Emails a new recovery link to the active customer with this (normalized)
   * email or id, unless one was asked for in the last
   * `PASSWORD_RECOVERY_COOLDOWN_MS`. A link sent before stops working.
   * @returns whether a link was sent: false when recovery is not
   *   `available`, there is no such active customer with an email, or one
   *   was sent lately.
   */
  async sendRecoveryLink(
    key: CustomerKey,
    now: Date = new Date(),
  ): Promise<boolean> {
    const websiteUrl = this.outbox.store.websiteUrl;
    if (!this.outbox.enabled || !websiteUrl) return false;

    const token = newRecoveryToken();
    const customer = await this.customers.startPasswordRecovery(
      key,
      hashRecoveryToken(token),
      new Date(now.getTime() + PASSWORD_RECOVERY_TOKEN_TTL_MS),
      now,
      PASSWORD_RECOVERY_COOLDOWN_MS,
    );
    if (!customer?.email) return false;
    const link = `${websiteUrl}/passwordrecovery/confirm?token=${token}`;
    // Sent once, after the response, and never stored: the link is the only
    // copy of the token.
    this.outbox.sendPrivately(
      passwordRecoveryEmail(
        { ...customer, email: customer.email },
        link,
        this.outbox.store,
        PASSWORD_RECOVERY_TOKEN_TTL_MS,
      ),
      now,
    );
    return true;
  }

  /** Whether a recovery link still works, and for which account. */
  async check(
    token: string,
    now: Date = new Date(),
  ): Promise<CustomerPasswordRecoveryCheckResponseDto> {
    const customer = await this.findByToken(token, now);
    return {
      Data: { Email: customer.email ?? '' },
      Message: DEFAULT_SUCCESS_MESSAGE,
      ErrorList: [''],
    };
  }

  /**
   * Sets the new password with a recovery link's token, which then stops
   * working. Every token issued before is signed out; the customer signs in
   * with the new password.
   */
  async confirm(
    request: CustomerPasswordRecoveryConfirmRequestDto,
    now: Date = new Date(),
  ): Promise<CustomerPasswordRecoveryResponseDto> {
    const { Token, NewPassword, ConfirmNewPassword } = request.Data;
    if (NewPassword !== ConfirmNewPassword) {
      throw new BadRequestException({
        message: VALIDATION_ERROR_MESSAGE,
        errors: ['Data.ConfirmNewPassword must match Data.NewPassword'],
      });
    }
    // Checked first so a wrong token costs no password hash.
    await this.findByToken(Token, now);

    const passwordHash = await this.passwords.hash(NewPassword);
    const customerId = await this.customers.completePasswordRecovery(
      hashRecoveryToken(Token),
      passwordHash,
      now,
    );
    // Used by a concurrent request in between.
    if (customerId === null) throw invalidLink();
    await this.devices.signedOutEverywhere(customerId);
    return { Message: PASSWORD_RECOVERED_MESSAGE, ErrorList: [''] };
  }

  private async findByToken(
    token: string,
    now: Date,
  ): Promise<PasswordRecoveryCustomer> {
    const customer = TOKEN_PATTERN.test(token)
      ? await this.customers.findByPasswordRecoveryToken(
          hashRecoveryToken(token),
          now,
        )
      : null;
    if (!customer) throw invalidLink();
    return customer;
  }
}

function invalidLink(): BadRequestException {
  return new BadRequestException({
    message: INVALID_RECOVERY_LINK_MESSAGE,
    errors: ['Data.Token is wrong, used or expired; ask for a new link'],
  });
}
