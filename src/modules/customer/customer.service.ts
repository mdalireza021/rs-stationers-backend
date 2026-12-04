import { Injectable } from '@nestjs/common';
import { SAMPLE_CUSTOMER_LOGIN_DATA } from './customer.constants.js';
import type {
  CustomerLoginDataDto,
  CustomerLoginResponseDto,
} from './dto/customer-login-response.dto.js';

@Injectable()
export class CustomerService {
  /** Login result in the mobile app's `Data` / `Message` / `ErrorList` envelope. */
  async login(): Promise<CustomerLoginResponseDto> {
    return {
      Data: await this.authenticateCustomer(),
      Message: '',
      ErrorList: [''],
    };
  }

  /**
   * Source of the login data. Returns the sample customer for now; replace
   * with a MongoDB lookup, a timing-safe credential check and a signed
   * customer JWT once customers are stored.
   */
  private authenticateCustomer(): Promise<CustomerLoginDataDto> {
    return Promise.resolve(structuredClone(SAMPLE_CUSTOMER_LOGIN_DATA));
  }
}
