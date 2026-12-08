import type { ExecutionContext } from '@nestjs/common';
import {
  AuthenticationError,
  AuthenticationRegistry,
} from '@nestjs/authentication';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { CustomerTokenProvider } from './customer-token.provider.js';
import { CustomerTokenService } from './customer-token.service.js';

const SECRET = 'unit-test-secret-that-is-at-least-32-bytes';

describe('CustomerTokenProvider', () => {
  const registerProvider = vi.fn();
  const tokens = { isRevoked: vi.fn() };
  let provider: CustomerTokenProvider;
  let jwt: JwtService;

  const nowSeconds = () => Math.floor(Date.now() / 1000);

  const contextWith = (headers: Record<string, string>): ExecutionContext =>
    ({
      getType: () => 'http',
      switchToHttp: () => ({ getRequest: () => ({ headers }) }),
    }) as unknown as ExecutionContext;

  const sign = (payload: Record<string, unknown>, secret = SECRET) =>
    jwt.sign(payload, { secret, algorithm: 'HS256' });

  beforeEach(async () => {
    registerProvider.mockReset();
    tokens.isRevoked.mockReset().mockResolvedValue(false);

    const moduleRef = await Test.createTestingModule({
      imports: [
        JwtModule.register({
          secret: SECRET,
          verifyOptions: { algorithms: ['HS256'] },
        }),
      ],
      providers: [
        CustomerTokenProvider,
        { provide: CustomerTokenService, useValue: tokens },
        { provide: AuthenticationRegistry, useValue: { registerProvider } },
      ],
    }).compile();

    provider = moduleRef.get(CustomerTokenProvider);
    jwt = moduleRef.get(JwtService);
  });

  it('registers itself with the authentication registry', () => {
    expect(registerProvider).toHaveBeenCalledWith(provider);
  });

  it('treats a request without a Token header as a guest', async () => {
    await expect(provider.authenticate(contextWith({}))).resolves.toBeNull();
    await expect(
      provider.authenticate(contextWith({ token: '  ' })),
    ).resolves.toBeNull();
  });

  it('authenticates a valid token, including a fractional exp', async () => {
    const exp = nowSeconds() + 3600 + 0.5;
    const iat = nowSeconds() - 10;
    const token = sign({ CustomerId: 6039754, exp, iat });

    await expect(
      provider.authenticate(contextWith({ token })),
    ).resolves.toEqual({
      user: { customerId: 6039754, issuedAt: iat },
      session: { CustomerId: 6039754, exp, iat },
    });
    expect(tokens.isRevoked).toHaveBeenCalledWith(token);
  });

  it("passes on the token's version, for the session check", async () => {
    const exp = nowSeconds() + 3600;
    const iat = nowSeconds() - 10;
    const token = sign({ CustomerId: 7, exp, iat, pv: 2 });

    await expect(
      provider.authenticate(contextWith({ token })),
    ).resolves.toEqual({
      user: { customerId: 7, issuedAt: iat, tokenVersion: 2 },
      session: { CustomerId: 7, exp, iat, pv: 2 },
    });
  });

  it('rejects a revoked token with a 401 error', async () => {
    tokens.isRevoked.mockResolvedValue(true);
    const token = sign({ CustomerId: 1, exp: nowSeconds() + 60 });

    await expect(
      provider.authenticate(contextWith({ token })),
    ).rejects.toMatchObject({ status: 401, code: 'invalid_token' });
  });

  it.each([
    [
      'signed with another secret',
      () =>
        sign(
          { CustomerId: 1, exp: nowSeconds() + 60 },
          'another-secret-that-is-also-32-bytes-long',
        ),
    ],
    ['expired', () => sign({ CustomerId: 1, exp: nowSeconds() - 60 })],
    ['without exp', () => sign({ CustomerId: 1 })],
    ['without CustomerId', () => sign({ exp: nowSeconds() + 60 })],
    [
      'with a string CustomerId',
      () => sign({ CustomerId: '1', exp: nowSeconds() + 60 }),
    ],
    [
      'with a non-positive CustomerId',
      () => sign({ CustomerId: 0, exp: nowSeconds() + 60 }),
    ],
    [
      'with a fractional CustomerId',
      () => sign({ CustomerId: 1.5, exp: nowSeconds() + 60 }),
    ],
    [
      'with a negative token version',
      () => sign({ CustomerId: 1, exp: nowSeconds() + 60, pv: -1 }),
    ],
    [
      'with a string token version',
      () => sign({ CustomerId: 1, exp: nowSeconds() + 60, pv: '1' }),
    ],
    ['malformed', () => 'not-a-jwt'],
    [
      'unsigned (alg none)',
      () =>
        [
          Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url'),
          Buffer.from(
            JSON.stringify({ CustomerId: 1, exp: nowSeconds() + 60 }),
          ).toString('base64url'),
          '',
        ].join('.'),
    ],
  ])('rejects a token %s with a 401 error', async (_case, makeToken) => {
    const result = provider.authenticate(contextWith({ token: makeToken() }));

    await expect(result).rejects.toBeInstanceOf(AuthenticationError);
    await expect(result).rejects.toMatchObject({
      status: 401,
      message: 'Invalid or expired token',
      code: 'invalid_token',
    });
  });
});
