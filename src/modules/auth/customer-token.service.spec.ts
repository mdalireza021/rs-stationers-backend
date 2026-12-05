import { AuthenticationRegistry } from '@nestjs/authentication';
import type { ExecutionContext } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { CustomerTokenProvider } from './customer-token.provider.js';
import {
  CUSTOMER_TOKEN_TTL_SECONDS,
  CustomerTokenService,
} from './customer-token.service.js';
import { RevokedToken } from './schemas/revoked-token.schema.js';

const SECRET = 'unit-test-secret-that-is-at-least-32-bytes';

describe('CustomerTokenService', () => {
  let tokens: CustomerTokenService;
  let provider: CustomerTokenProvider;
  let jwt: JwtService;
  const exec = <T>(value: T) => ({ exec: () => Promise.resolve(value) });
  type Filter = { tokenHash: string };
  const revokedTokens = {
    updateOne:
      vi.fn<(filter: Filter, update: object, options: object) => unknown>(),
    exists: vi.fn<(filter: Filter) => unknown>(),
  };

  beforeEach(async () => {
    revokedTokens.updateOne.mockReset().mockReturnValue(exec({}));
    revokedTokens.exists.mockReset().mockReturnValue(exec(null));

    const moduleRef = await Test.createTestingModule({
      imports: [
        JwtModule.register({
          secret: SECRET,
          verifyOptions: { algorithms: ['HS256'] },
        }),
      ],
      providers: [
        CustomerTokenService,
        CustomerTokenProvider,
        { provide: getModelToken(RevokedToken.name), useValue: revokedTokens },
        {
          provide: AuthenticationRegistry,
          useValue: { registerProvider: vi.fn() },
        },
      ],
    }).compile();

    tokens = moduleRef.get(CustomerTokenService);
    provider = moduleRef.get(CustomerTokenProvider);
    jwt = moduleRef.get(JwtService);
  });

  it('signs a token, with the token version, that CustomerTokenProvider accepts', async () => {
    const token = await tokens.sign(42, 3);
    const context = {
      getType: () => 'http',
      switchToHttp: () => ({ getRequest: () => ({ headers: { token } }) }),
    } as unknown as ExecutionContext;

    const now = Math.floor(Date.now() / 1000);
    const result = await provider.authenticate(context);

    expect(result?.user).toEqual({
      customerId: 42,
      issuedAt: expect.any(Number) as unknown,
      tokenVersion: 3,
    });
    expect(result?.session).toMatchObject({ CustomerId: 42, pv: 3 });
    expect(result?.session?.exp).toBeGreaterThanOrEqual(
      now + CUSTOMER_TOKEN_TTL_SECONDS - 5,
    );
    expect(result?.session?.exp).toBeLessThanOrEqual(
      now + CUSTOMER_TOKEN_TTL_SECONDS + 5,
    );
  });

  it('issues a different token each time, even within the same second', async () => {
    const first = await tokens.sign(42, 0);
    const second = await tokens.sign(42, 0);

    expect(second).not.toBe(first);
    const claims = [first, second].map((token) =>
      jwt.decode<{ iat: number; jti: string }>(token),
    );
    expect(claims[0].jti).toMatch(/^[0-9a-f-]{36}$/);
    expect(claims[1].jti).not.toBe(claims[0].jti);
  });

  it('revokes a valid token until it expires, storing only its hash', async () => {
    const token = await tokens.sign(42, 0);
    const { exp } = jwt.decode<{ exp: number }>(token);

    await expect(tokens.revoke(token)).resolves.toBe(true);

    const [filter, update, options] = revokedTokens.updateOne.mock.calls[0];
    expect(Object.keys(filter)).toEqual(['tokenHash']);
    expect(filter.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(filter)).not.toContain(token);
    expect(update).toEqual({
      $setOnInsert: { ...filter, expiresAt: new Date(exp * 1000) },
    });
    expect(options).toEqual({ upsert: true });
  });

  it.each([
    ['malformed', () => Promise.resolve('not-a-jwt')],
    [
      'expired',
      () =>
        jwt.signAsync(
          { CustomerId: 1, exp: Math.floor(Date.now() / 1000) - 60 },
          { algorithm: 'HS256' },
        ),
    ],
  ])('does nothing for a %s token', async (_case, makeToken) => {
    await expect(tokens.revoke(await makeToken())).resolves.toBe(false);
    expect(revokedTokens.updateOne).not.toHaveBeenCalled();
  });

  it('reports whether a token was revoked', async () => {
    await expect(tokens.isRevoked('a')).resolves.toBe(false);

    revokedTokens.exists.mockReturnValue(exec({ _id: 'x' }));
    await expect(tokens.isRevoked('a')).resolves.toBe(true);
    expect(revokedTokens.exists.mock.calls[0][0].tokenHash).toMatch(
      /^[0-9a-f]{64}$/,
    );
  });

  it('makes the provider reject a revoked token', async () => {
    const token = await tokens.sign(42, 0);
    revokedTokens.exists.mockReturnValue(exec({ _id: 'x' }));
    const context = {
      getType: () => 'http',
      switchToHttp: () => ({ getRequest: () => ({ headers: { token } }) }),
    } as unknown as ExecutionContext;

    await expect(provider.authenticate(context)).rejects.toMatchObject({
      status: 401,
    });
  });
});
