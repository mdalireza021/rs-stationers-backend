import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { AppStartRequestDto } from './app-start.dto.js';

const invalid = (body: object): string[] =>
  validateSync(plainToInstance(AppStartRequestDto, body)).map(
    (error) => error.property,
  );

describe('AppStartRequestDto', () => {
  it.each([5, 10, 20])('accepts device type %i', (deviceType) => {
    expect(invalid({ deviceType, subscriptionId: 'abc:APA91-_x' })).toEqual([]);
  });

  it.each([0, 6, '5', null, undefined])(
    'refuses device type %j',
    (deviceType) => {
      expect(invalid({ deviceType, subscriptionId: 'token' })).toEqual([
        'deviceType',
      ]);
    },
  );

  it.each(['', 'two words', 'x'.repeat(4097), 12, undefined])(
    'refuses the token %j',
    (subscriptionId) => {
      expect(invalid({ deviceType: 5, subscriptionId })).toEqual([
        'subscriptionId',
      ]);
    },
  );
});
