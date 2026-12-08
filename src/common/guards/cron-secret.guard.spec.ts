import { type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../../config/configuration.js';
import { CronSecretGuard } from './cron-secret.guard.js';

const SECRET = 'a-cron-secret-of-32-characters!!';

const guardWith = (cronSecret: string | null) =>
  new CronSecretGuard({
    get: () => cronSecret,
  } as unknown as ConfigService<AppConfig, true>);

const contextWith = (authorization?: string) =>
  ({
    switchToHttp: () => ({
      getRequest: () => ({
        header: (name: string) =>
          name === 'authorization' ? authorization : undefined,
      }),
    }),
  }) as unknown as ExecutionContext;

describe('CronSecretGuard', () => {
  it('lets the scheduler in with the secret as a bearer token', () => {
    expect(guardWith(SECRET).canActivate(contextWith(`Bearer ${SECRET}`))).toBe(
      true,
    );
  });

  it.each([
    ['no header', undefined],
    ['another secret', 'Bearer another-secret-of-32-characters'],
    ['the secret without Bearer', SECRET],
    ['an empty token', 'Bearer '],
  ])('refuses %s', (_case, authorization) => {
    expect(() =>
      guardWith(SECRET).canActivate(contextWith(authorization)),
    ).toThrow(UnauthorizedException);
  });

  it('refuses everyone while CRON_SECRET is not set', () => {
    expect(() =>
      guardWith(null).canActivate(contextWith('Bearer anything-at-all')),
    ).toThrow(UnauthorizedException);
  });
});
