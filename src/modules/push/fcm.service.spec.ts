import { generateKeyPairSync } from 'node:crypto';
import type { FirebaseServiceAccountService } from '../mobile-api/firebase-service-account.service.js';
import {
  buildMessage,
  classifyFailure,
  FcmService,
  PUSH_CHANNEL_ID,
  PushUnavailableError,
  type PushPayload,
} from './fcm.service.js';

const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const account = {
  type: 'service_account' as const,
  project_id: 'rs-demo',
  private_key_id: 'key1',
  private_key: privateKey,
  client_email: 'push@rs-demo.iam.gserviceaccount.com',
  client_id: '1',
  token_uri: 'https://oauth2.googleapis.com/token',
};

const payload: PushPayload = {
  title: 'Order placed',
  body: 'Thanks!',
  data: { itemType: '40', itemId: '7' },
  collapseKey: 'order-7',
  ttlSeconds: 86400,
};

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status });

describe('FcmService', () => {
  const credentials = vi.fn();
  const fetchMock = vi.fn();
  let service: FcmService;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', fetchMock);
    credentials.mockResolvedValue(account);
    service = new FcmService({
      credentials,
    } as unknown as FirebaseServiceAccountService);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** Google's token answer first, then FCM's answers in order. */
  const answers = (...fcm: Response[]) => {
    fetchMock.mockImplementation((url: string) =>
      url.startsWith('https://oauth2.googleapis.com')
        ? Promise.resolve(json({ access_token: 'tok', expires_in: 3600 }))
        : Promise.resolve(fcm.shift() ?? json({})),
    );
  };

  it('signs in with a signed JWT and sends each token one message', async () => {
    answers(json({}), json({}));

    const result = await service.send(['t1', 't2'], payload);

    expect(result).toEqual({
      sent: 2,
      failed: 0,
      invalidTokens: [],
      firstError: null,
    });
    const [tokenUrl, tokenInit] = fetchMock.mock.calls[0] as [
      string,
      RequestInit,
    ];
    expect(tokenUrl).toBe('https://oauth2.googleapis.com/token');
    const form = new URLSearchParams(tokenInit.body as URLSearchParams);
    expect(form.get('grant_type')).toBe(
      'urn:ietf:params:oauth:grant-type:jwt-bearer',
    );
    const [header, claims, signature] = form.get('assertion')!.split('.');
    expect(JSON.parse(Buffer.from(header, 'base64url').toString())).toEqual({
      alg: 'RS256',
      typ: 'JWT',
      kid: 'key1',
    });
    expect(
      JSON.parse(Buffer.from(claims, 'base64url').toString()),
    ).toMatchObject({
      iss: account.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
    });
    expect(signature.length).toBeGreaterThan(100);

    const [fcmUrl, fcmInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(fcmUrl).toBe(
      'https://fcm.googleapis.com/v1/projects/rs-demo/messages:send',
    );
    expect((fcmInit.headers as Record<string, string>).authorization).toBe(
      'Bearer tok',
    );
  });

  it('signs in once for many sends', async () => {
    answers();
    await service.send(['t1'], payload);
    await service.send(['t2'], payload);
    const tokenCalls = fetchMock.mock.calls.filter(([url]) =>
      (url as string).startsWith('https://oauth2'),
    );
    expect(tokenCalls).toHaveLength(1);
  });

  it('counts failures and marks only dead tokens for deletion', async () => {
    answers(
      json(
        {
          error: {
            status: 'NOT_FOUND',
            details: [{ errorCode: 'UNREGISTERED' }],
          },
        },
        404,
      ),
      json({ error: { status: 'UNAVAILABLE' } }, 503),
      json({}),
    );

    const result = await service.send(['dead', 'busy', 'ok'], payload);

    expect(result.sent).toBe(1);
    expect(result.failed).toBe(2);
    expect(result.invalidTokens).toEqual(['dead']);
    expect(result.firstError).toBe('UNREGISTERED');
  });

  it('signs in again once when FCM refuses the token as stale', async () => {
    answers(json({ error: { status: 'UNAUTHENTICATED' } }, 401), json({}));
    const result = await service.send(['t1'], payload);
    expect(result.sent).toBe(1);
    const tokenCalls = fetchMock.mock.calls.filter(([url]) =>
      (url as string).startsWith('https://oauth2'),
    );
    expect(tokenCalls).toHaveLength(2);
  });

  it('survives a network error without leaking it', async () => {
    fetchMock.mockImplementation((url: string) =>
      url.startsWith('https://oauth2')
        ? Promise.resolve(json({ access_token: 'tok' }))
        : Promise.reject(new Error('connect ECONNREFUSED secret-host')),
    );
    const result = await service.send(['t1'], payload);
    expect(result).toMatchObject({
      sent: 0,
      failed: 1,
      firstError: 'NETWORK_ERROR',
    });
  });

  it('sends nothing for no tokens, even without a service account', async () => {
    credentials.mockResolvedValue(null);
    await expect(service.send([], payload)).resolves.toMatchObject({ sent: 0 });
  });

  it('is unavailable without a service account', async () => {
    credentials.mockResolvedValue(null);
    await expect(service.send(['t1'], payload)).rejects.toBeInstanceOf(
      PushUnavailableError,
    );
  });

  it('is unavailable when the key cannot be decrypted', async () => {
    credentials.mockRejectedValue(new Error('bad tag'));
    await expect(service.send(['t1'], payload)).rejects.toBeInstanceOf(
      PushUnavailableError,
    );
  });
});

describe('buildMessage', () => {
  it('is a high priority Android notification with the item in its data', () => {
    expect(
      buildMessage('tok', { ...payload, imageUrl: 'https://x/y.jpg' }),
    ).toEqual({
      message: {
        token: 'tok',
        notification: {
          title: 'Order placed',
          body: 'Thanks!',
          image: 'https://x/y.jpg',
        },
        data: { itemType: '40', itemId: '7' },
        android: {
          priority: 'HIGH',
          ttl: '86400s',
          collapse_key: 'order-7',
          notification: { channel_id: PUSH_CHANNEL_ID },
        },
      },
    });
  });

  it('leaves out an image and a collapse key it has none of', () => {
    const message = buildMessage('tok', {
      title: 't',
      body: 'b',
      data: { itemType: '0', itemId: '' },
      ttlSeconds: 60,
    }) as { message: { notification: object; android: object } };
    expect(message.message.notification).toEqual({ title: 't', body: 'b' });
    expect(message.message.android).not.toHaveProperty('collapse_key');
  });
});

describe('classifyFailure', () => {
  it('deletes the token only for UNREGISTERED or an invalid token field', async () => {
    expect(
      await classifyFailure(
        json({ error: { details: [{ errorCode: 'UNREGISTERED' }] } }, 404),
      ),
    ).toEqual({ code: 'UNREGISTERED', invalid: true });
    expect(
      await classifyFailure(
        json(
          {
            error: {
              status: 'INVALID_ARGUMENT',
              details: [{ fieldViolations: [{ field: 'message.token' }] }],
            },
          },
          400,
        ),
      ),
    ).toEqual({ code: 'INVALID_ARGUMENT', invalid: true });
  });

  it('keeps the tokens when the payload is what is wrong', async () => {
    expect(
      await classifyFailure(
        json(
          {
            error: {
              status: 'INVALID_ARGUMENT',
              details: [{ fieldViolations: [{ field: 'message.data' }] }],
            },
          },
          400,
        ),
      ),
    ).toEqual({ code: 'INVALID_ARGUMENT', invalid: false });
  });

  it('names a body that is not JSON by its status', async () => {
    expect(
      await classifyFailure(new Response('<html>', { status: 502 })),
    ).toEqual({ code: 'HTTP_502', invalid: false });
  });
});
