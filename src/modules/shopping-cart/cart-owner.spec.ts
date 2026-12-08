import { BadRequestException } from '@nestjs/common';
import { cartOwner } from './cart-owner.js';

const client = (deviceId: string | null) => ({
  deviceId,
  userAgent: null,
  isMobileApp: false,
});

describe('cartOwner', () => {
  it("uses the customer's account when signed in", () => {
    expect(cartOwner({ customerId: 7 }, client('device-1'))).toEqual({
      key: 'customer:7',
      customerId: 7,
      deviceId: 'device-1',
    });
  });

  it('uses the device for guests', () => {
    expect(cartOwner(null, client('device-1'))).toEqual({
      key: 'guest:device-1',
      customerId: null,
      deviceId: 'device-1',
    });
  });

  it('needs a deviceId for guests', () => {
    expect(() => cartOwner(null, client(null))).toThrow(BadRequestException);
    expect(() => cartOwner(undefined, undefined)).toThrow(BadRequestException);
  });
});
