import { Test } from '@nestjs/testing';
import { SAMPLE_CUSTOMER_LOGIN_DATA } from './customer.constants.js';
import { CustomerService } from './customer.service.js';

describe('CustomerService', () => {
  let service: CustomerService;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [CustomerService],
    }).compile();

    service = moduleRef.get(CustomerService);
  });

  it('returns the login data in the Data/Message/ErrorList envelope', async () => {
    await expect(service.login()).resolves.toEqual({
      Data: SAMPLE_CUSTOMER_LOGIN_DATA,
      Message: '',
      ErrorList: [''],
    });
  });

  it('keeps the client contract property names, including AvailableCitys', async () => {
    const { Data } = await service.login();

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
    expect(Data?.CustomerInfo?.AvailableDistrict?.[0]?.Text).toBe('Dhaka');
    expect(Data?.CustomerInfo?.DateOfBirth).toBe('2026-12-04T17:33:00+06:00');
  });

  it('returns a copy, so callers cannot change the sample data', async () => {
    const first = await service.login();
    first.Data!.CustomerInfo!.FirstName = 'Changed';
    first.Data!.CustomerInfo!.AvailableCitys![0].Text = 'Changed';

    const second = await service.login();
    expect(second.Data?.CustomerInfo?.FirstName).toBe('Filip');
    expect(second.Data?.CustomerInfo?.AvailableCitys?.[0].Text).toBe('Mirpur');
  });
});
