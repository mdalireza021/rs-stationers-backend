import { Test } from '@nestjs/testing';
import {
  DEFAULT_CUSTOMER_LOGIN_FORM,
  MOCK_CUSTOMER_LOGIN_DATA,
} from './customer.constants.js';
import { CustomerService } from './customer.service.js';
import type { CustomerLoginRequestDto } from './dto/customer-login-request.dto.js';

describe('CustomerService', () => {
  let service: CustomerService;

  const loginRequest: CustomerLoginRequestDto = {
    Data: {
      Phone: null,
      Otp: null,
      ChoosenEmail: null,
      Email: 'test@gmail.com',
      PhoneEnabled: false,
      Password: '123456',
      RememberMe: false,
    },
  };

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [CustomerService],
    }).compile();

    service = moduleRef.get(CustomerService);
  });

  describe('getLogin', () => {
    it('returns the login form defaults in the Data/Message/ErrorList envelope', async () => {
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

    it('returns a copy, so callers cannot change the defaults', async () => {
      const first = await service.getLogin();
      first.Data!.Email = 'changed@example.com';

      const second = await service.getLogin();
      expect(second.Data?.Email).toBeNull();
      expect(DEFAULT_CUSTOMER_LOGIN_FORM.Email).toBeNull();
    });
  });

  describe('login', () => {
    it('returns the mock login data in the Data/Message/ErrorList envelope', async () => {
      await expect(service.login(loginRequest)).resolves.toEqual({
        Data: MOCK_CUSTOMER_LOGIN_DATA,
        Message: '',
        ErrorList: [''],
      });
    });

    it('keeps the client contract property names, including AvailableCitys', async () => {
      const { Data } = await service.login(loginRequest);

      expect(Object.keys(Data ?? {})).toEqual(['CustomerInfo', 'Token']);
      expect(Data?.CustomerInfo).toHaveProperty('AvailableCitys', [
        {
          Disabled: false,
          Group: null,
          Selected: false,
          Text: 'Mirpur',
          Value: '0',
        },
      ]);
      expect(Data?.CustomerInfo).not.toHaveProperty('AvailableCities');
      expect(Data?.CustomerInfo).not.toHaveProperty('UsernamesEnabled');
      expect(Data?.CustomerInfo).not.toHaveProperty('Username');
      expect(Data?.CustomerInfo?.AvailableDistrict?.[0]?.Text).toBe('Dhaka');
      expect(Data?.CustomerInfo?.DateOfBirth).toBe('2026-12-04T17:33:00+06:00');
    });

    it('returns a copy, so callers cannot change the mock data', async () => {
      const first = await service.login(loginRequest);
      first.Data!.CustomerInfo!.FirstName = 'Changed';
      first.Data!.CustomerInfo!.AvailableCitys![0].Text = 'Changed';

      const second = await service.login(loginRequest);
      expect(second.Data?.CustomerInfo?.FirstName).toBe('');
      expect(second.Data?.CustomerInfo?.AvailableCitys?.[0].Text).toBe(
        'Mirpur',
      );
    });
  });

  describe('logout', () => {
    it('returns the logout result without a Data property', async () => {
      const result = await service.logout();

      expect(result).toEqual({ Message: '', ErrorList: [''] });
      expect(result).not.toHaveProperty('Data');
    });
  });
});
