import { BadRequestException } from '@nestjs/common';
import { ParseObjectIdPipe } from './parse-object-id.pipe.js';

describe('ParseObjectIdPipe', () => {
  const pipe = new ParseObjectIdPipe();
  const metadata = { type: 'param' as const, data: 'itemId' };

  it('accepts a MongoDB id, in lowercase', () => {
    expect(pipe.transform('6750A1B2C3D4E5F601234567', metadata)).toBe(
      '6750a1b2c3d4e5f601234567',
    );
  });

  it.each(['', 'abc', '6750a1b2c3d4e5f60123456', '6750a1b2c3d4e5f60123456z'])(
    'rejects %j with a 400 naming the parameter',
    (value) => {
      expect(() => pipe.transform(value, metadata)).toThrow(
        BadRequestException,
      );
      try {
        pipe.transform(value, metadata);
      } catch (error) {
        expect((error as BadRequestException).getResponse()).toEqual({
          message: 'Validation failed',
          errors: ['itemId must be 24 hexadecimal characters'],
        });
      }
    },
  );
});
