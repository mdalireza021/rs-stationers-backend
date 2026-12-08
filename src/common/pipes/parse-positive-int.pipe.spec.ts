import { BadRequestException } from '@nestjs/common';
import { MAX_ID, ParsePositiveIntPipe } from './parse-positive-int.pipe.js';

describe('ParsePositiveIntPipe', () => {
  const pipe = new ParsePositiveIntPipe();
  const parse = (value: string | number) =>
    pipe.transform(value, { type: 'param', data: 'productId' });

  it('accepts whole numbers from 1 to MAX_ID, as text or already converted', () => {
    expect(parse('1')).toBe(1);
    expect(parse('1001')).toBe(1001);
    expect(parse(String(MAX_ID))).toBe(MAX_ID);
    expect(parse(1001)).toBe(1001);
  });

  it.each<string | number>([
    '0',
    '-1',
    '1.5',
    'abc',
    '',
    '  ',
    String(MAX_ID + 1),
    '99999999999999999999',
    0,
    -3,
    2.5,
    Number.NaN,
  ])('rejects %j', (value) => {
    let error: unknown;
    try {
      parse(value);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getResponse()).toEqual({
      message: 'Validation failed',
      errors: [`productId must be a whole number from 1 to ${MAX_ID}`],
    });
  });
});
