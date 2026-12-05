import { BadRequestException } from '@nestjs/common';
import { ParseCouponCodePipe } from './parse-coupon-code.pipe.js';

describe('ParseCouponCodePipe', () => {
  const pipe = new ParseCouponCodePipe();
  const metadata = { type: 'param' as const, data: 'couponCode' };

  it('accepts a coupon code in upper case', () => {
    expect(pipe.transform(' welcome-100_x ', metadata)).toBe('WELCOME-100_X');
  });

  it('refuses anything else', () => {
    for (const value of ['', 'two words', 'a'.repeat(51), 'é']) {
      expect(() => pipe.transform(value, metadata)).toThrow(
        BadRequestException,
      );
    }
  });
});
