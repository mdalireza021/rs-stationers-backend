import {
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { CustomerRepository } from '../customer/customer.repository.js';
import { PasswordHasher } from '../customer/password-hasher.js';
import { SystemErrorCode, SystemException } from './system.errors.js';

/**
 * Confirms the signed-in administrator's password for a dangerous action.
 * There is no MFA here, so this is the "recent authentication" check. Wrong
 * passwords count towards the account's normal sign-in lockout.
 */
@Injectable()
export class ReauthService {
  constructor(
    private readonly customers: CustomerRepository,
    private readonly passwords: PasswordHasher,
  ) {}

  async confirm(
    customerId: number,
    password: string,
    now: Date = new Date(),
  ): Promise<void> {
    const attempt = await this.customers.reserveLoginAttempt(
      { customerId },
      now,
    );
    if (attempt.status === 'unknown') throw new UnauthorizedException();
    if (attempt.status === 'locked') {
      throw new HttpException(
        {
          message: 'Too many wrong passwords. Try again later.',
          errors: [`Locked until ${attempt.lockedUntil.toISOString()}`],
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const { passwordHash } = attempt.customer;
    const ok =
      !!passwordHash && (await this.passwords.verify(password, passwordHash));
    if (!ok) {
      throw new SystemException(
        SystemErrorCode.ReauthFailed,
        'The password does not match your account',
      );
    }
    await this.customers.resetFailedLogins(customerId);
  }
}
