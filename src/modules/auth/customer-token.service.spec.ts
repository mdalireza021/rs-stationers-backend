import { AuthenticationRegistry } from '@nestjs/authentication';
import type { ExecutionContext } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { CustomerTokenProvider } from './customer-token.provider.js';
import {
  CUSTOMER_TOKEN_TTL_SECONDS,
  CustomerTokenService,
} from './customer-token.service.js';
import { revokedTokens } from '../../database/schema/system.js';
import { DATABASE } from '../../database/database.constants.js';
import {
  createTestDatabase,
  type TestDatabase,
} from '../../database/testing/test-database.js';

const SECRET = 'unit-test-secret-that-is-at-least-32-bytes';

import { afterAll, beforeAll, beforeEach } from 'vitest';

describe('CustomerTokenService', () => {
  let tokens: CustomerTokenService;
  let provider: CustomerTokenProvider;
  let jwt: JwtService;
  let testDb: TestDatabase;

  beforeAll(async () => {
    testDb = await createTestDatabase();
  });
  afterAll(() => testDb.close());

  beforeEach(async () => {
    await testDb.db.delete(revokedTokens);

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
        { provide: DATABASE, useFactory: () => testDb.db },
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
    await expect(tokens.revoke(token)).resolves.toBe(true);

    const rows = await testDb.db.select().from(revokedTokens);
    expect(rows).toHaveLength(1);
    expect(rows[0].tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0].tokenHash).not.toContain(token);
    expect(rows[0].expiresAt).toEqual(new Date(exp * 1000));
    await expect(tokens.isRevoked(token)).resolves.toBe(true);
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
    expect(await testDb.db.select().from(revokedTokens)).toEqual([]);
  });

  it('reports whether a token was revoked', async () => {
    const token = await tokens.sign(42, 0);
    await expect(tokens.isRevoked(token)).resolves.toBe(false);
    await tokens.revoke(token);
    await expect(tokens.isRevoked(token)).resolves.toBe(true);
    await expect(tokens.isRevoked('another')).resolves.toBe(false);
  });

  it('forgets revocations of tokens that expired anyway', async () => {
    const token = await tokens.sign(42, 0);
    await tokens.revoke(token);
    expect(await tokens.deleteExpired(new Date())).toBe(0);
    expect(
      await tokens.deleteExpired(new Date(Date.now() + 31 * 86_400_000)),
    ).toBe(1);
  });

  it('makes the provider reject a revoked token', async () => {
    const token = await tokens.sign(42, 0);
    await tokens.revoke(token);
    const context = {
      getType: () => 'http',
      switchToHttp: () => ({ getRequest: () => ({ headers: { token } }) }),
    } as unknown as ExecutionContext;

    await expect(provider.authenticate(context)).rejects.toMatchObject({
      status: 401,
    });
  });
});
