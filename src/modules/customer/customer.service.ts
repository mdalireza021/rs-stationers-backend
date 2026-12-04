import { Injectable } from '@nestjs/common';
import {
  DEFAULT_CUSTOMER_LOGIN_FORM,
  MOCK_CUSTOMER_LOGIN_DATA,
} from './customer.constants.js';
import type {
  CustomerLoginFormDto,
  CustomerLoginFormResponseDto,
} from './dto/customer-login-form.dto.js';
import type { CustomerLoginRequestDto } from './dto/customer-login-request.dto.js';
import type {
  CustomerLoginDataDto,
  CustomerLoginResponseDto,
} from './dto/customer-login-response.dto.js';
import type { CustomerLogoutResponseDto } from './dto/customer-logout-response.dto.js';

@Injectable()
export class CustomerService {
  /** Login form defaults in the mobile app's `Data` / `Message` / `ErrorList` envelope. */
  getLogin(): Promise<CustomerLoginFormResponseDto> {
    return Promise.resolve({
      Data: structuredClone(DEFAULT_CUSTOMER_LOGIN_FORM),
      Message: '',
      ErrorList: [''],
    });
  }

  /** Login result in the mobile app's `Data` / `Message` / `ErrorList` envelope. */
  async login(
    request: CustomerLoginRequestDto,
  ): Promise<CustomerLoginResponseDto> {
    return {
      Data: await this.resolveLogin(request.Data),
      Message: '',
      ErrorList: [''],
    };
  }

  /**
   * Logout result in the mobile app's `Message` / `ErrorList` envelope.
   * Customer tokens are stateless JWTs, so there is nothing to revoke yet;
   * add token revocation (e.g. a denylist checked by CustomerTokenProvider)
   * here once sessions are stored.
   */
  logout(): Promise<CustomerLogoutResponseDto> {
    return Promise.resolve({ Message: '', ErrorList: [''] });
  }

  /**
   * MOCK: returns the same mock customer and placeholder token for every
   * request. The credentials are NOT checked and no token is issued.
   *
   * Replace with real authentication once customers are stored: look the
   * customer up in MongoDB by email or phone, verify the password or OTP
   * timing-safely, throw an UnauthorizedException on failure, and sign a JWT
   * (`CustomerId`, `exp`) with JWT_SECRET so CustomerTokenProvider accepts it.
   */
  private resolveLogin(
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- unused until real authentication exists
    _credentials: CustomerLoginFormDto,
  ): Promise<CustomerLoginDataDto> {
    return Promise.resolve(structuredClone(MOCK_CUSTOMER_LOGIN_DATA));
  }
}
