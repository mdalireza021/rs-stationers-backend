import { UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { CustomerSessionService } from '../customer/customer-session.service.js';
import { CartOwnerService } from './cart-owner.service.js';

const client = { deviceId: 'device-1', userAgent: null, isMobileApp: true };
const session = { CustomerId: 7, exp: 2_000_000_000, iat: 1_900_000_000 };

describe('CartOwnerService', () => {
  let service: CartOwnerService;
  const sessions = { load: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        CartOwnerService,
        { provide: CustomerSessionService, useValue: sessions },
      ],
    }).compile();
    service = moduleRef.get(CartOwnerService);
  });

  it('uses the guest cart of the device without a Token, with no lookup', async () => {
    await expect(service.forRequest(null, client)).resolves.toEqual({
      key: 'guest:device-1',
      customerId: null,
      deviceId: 'device-1',
    });
    expect(sessions.load).not.toHaveBeenCalled();
  });

  it("uses the customer's cart once the Token is checked against the account", async () => {
    sessions.load.mockResolvedValue({ customerId: 7 });

    await expect(service.forRequest(session, client)).resolves.toEqual({
      key: 'customer:7',
      customerId: 7,
      deviceId: 'device-1',
    });
    expect(sessions.load).toHaveBeenCalledWith(session);
  });

  it('rejects a Token that outlived its account', async () => {
    sessions.load.mockRejectedValue(
      new UnauthorizedException('Invalid or expired token'),
    );

    await expect(service.forRequest(session, client)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
