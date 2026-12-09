import { createSign } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { redactCredentials } from '../../common/utils/redact.util.js';
import { FirebaseServiceAccountService } from '../mobile-api/firebase-service-account.service.js';
import { GOOGLE_TOKEN_URI } from '../mobile-api/service-account.js';

const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const REQUEST_TIMEOUT_MS = 8000;
/** Tokens sent to at the same time. */
export const FCM_CONCURRENCY = 20;
/** The channel the Android app creates for these pushes. */
export const PUSH_CHANNEL_ID = 'rs_stationers';
const TOKEN_REFRESH_MARGIN_MS = 60_000;

/** What one push says; the same for every device it goes to. */
export interface PushPayload {
  title: string;
  body: string;
  imageUrl?: string | null;
  /** The app's `itemType` and `itemId`; FCM data values are text. */
  data: { itemType: string; itemId: string };
  /** A newer push with the same key replaces an older one still waiting. */
  collapseKey?: string;
  /** How long FCM keeps it for an offline phone. */
  ttlSeconds: number;
}

/** How a send to a list of devices went. */
export interface FcmSendResult {
  sent: number;
  failed: number;
  /** Tokens FCM says are gone for good: delete them. */
  invalidTokens: string[];
  /** The first failure's code, for the history; never a token or a key. */
  firstError: string | null;
}

/** No Firebase service account is stored, or it cannot be used. */
export class PushUnavailableError extends Error {}

interface AccessToken {
  value: string;
  expiresAt: number;
  keyId: string;
}

const base64Url = (value: Buffer | string): string =>
  Buffer.from(value).toString('base64url');

/**
 * Sends pushes through the FCM HTTP v1 API with `fetch`, signing in with the
 * stored service account. No Firebase package: the signature is `node:crypto`,
 * which keeps Vercel's loader out of it. The access token is cached in memory
 * only to save a round trip; losing it costs one sign-in.
 */
@Injectable()
export class FcmService {
  private readonly logger = new Logger(FcmService.name);
  private cached: AccessToken | null = null;
  private signingIn: Promise<AccessToken> | null = null;

  constructor(private readonly accounts: FirebaseServiceAccountService) {}

  /**
   * Sends the push to each token and reports how it went. Never throws for a
   * device's failure.
   * @throws PushUnavailableError when no service account can be used.
   */
  async send(
    tokens: readonly string[],
    payload: PushPayload,
  ): Promise<FcmSendResult> {
    const result: FcmSendResult = {
      sent: 0,
      failed: 0,
      invalidTokens: [],
      firstError: null,
    };
    if (tokens.length === 0) return result;

    const { projectId } = await this.credentialsOrThrow();
    const url = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`;
    const queue = [...tokens];
    const worker = async (): Promise<void> => {
      for (let token = queue.shift(); token; token = queue.shift()) {
        const outcome = await this.sendOne(url, token, payload);
        if (outcome === 'sent') {
          result.sent++;
          continue;
        }
        result.failed++;
        result.firstError ??= outcome.code;
        if (outcome.invalid) result.invalidTokens.push(token);
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(FCM_CONCURRENCY, tokens.length) }, worker),
    );
    return result;
  }

  private async sendOne(
    url: string,
    token: string,
    payload: PushPayload,
  ): Promise<'sent' | { code: string; invalid: boolean }> {
    try {
      let response = await this.post(url, token, payload);
      if (response.status === 401) {
        // The cached sign-in went stale: sign in again, once.
        this.cached = null;
        response = await this.post(url, token, payload);
      }
      if (response.ok) return 'sent';
      return await classifyFailure(response);
    } catch (error) {
      const reason = error instanceof Error ? error.name : 'Error';
      this.logger.warn(`FCM request failed: ${redactCredentials(reason)}`);
      return { code: 'NETWORK_ERROR', invalid: false };
    }
  }

  private async post(
    url: string,
    token: string,
    payload: PushPayload,
  ): Promise<Response> {
    const { value } = await this.accessToken();
    return fetch(url, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${value}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(buildMessage(token, payload)),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  }

  private async credentialsOrThrow(): Promise<{ projectId: string }> {
    let account;
    try {
      account = await this.accounts.credentials();
    } catch {
      throw new PushUnavailableError('The Firebase key cannot be decrypted');
    }
    if (!account) {
      throw new PushUnavailableError('No Firebase service account is stored');
    }
    return { projectId: account.project_id };
  }

  /** A Google access token, from the cache while it is good for a while. */
  private async accessToken(): Promise<AccessToken> {
    const now = Date.now();
    if (this.cached && this.cached.expiresAt - TOKEN_REFRESH_MARGIN_MS > now) {
      return this.cached;
    }
    // Parallel sends share one sign-in.
    this.signingIn ??= this.signIn(now).finally(() => {
      this.signingIn = null;
    });
    return this.signingIn;
  }

  private async signIn(now: number): Promise<AccessToken> {
    const account = await this.accounts.credentials();
    if (!account) {
      throw new PushUnavailableError('No Firebase service account is stored');
    }
    const issuedAt = Math.floor(now / 1000);
    const unsigned = [
      base64Url(
        JSON.stringify({
          alg: 'RS256',
          typ: 'JWT',
          kid: account.private_key_id,
        }),
      ),
      base64Url(
        JSON.stringify({
          iss: account.client_email,
          scope: FCM_SCOPE,
          aud: GOOGLE_TOKEN_URI,
          iat: issuedAt,
          exp: issuedAt + 3600,
        }),
      ),
    ].join('.');
    const signature = createSign('RSA-SHA256')
      .update(unsigned)
      .sign(account.private_key);
    const response = await fetch(GOOGLE_TOKEN_URI, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${unsigned}.${base64Url(signature)}`,
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new PushUnavailableError(
        `Google refused the service account (${response.status})`,
      );
    }
    const body = (await response.json()) as {
      access_token?: string;
      expires_in?: number;
    };
    if (!body.access_token) {
      throw new PushUnavailableError('Google sent no access token');
    }
    this.cached = {
      value: body.access_token,
      expiresAt: now + (body.expires_in ?? 3600) * 1000,
      keyId: account.private_key_id,
    };
    return this.cached;
  }
}

/** The FCM v1 message for one device. */
export function buildMessage(token: string, payload: PushPayload): object {
  return {
    message: {
      token,
      notification: {
        title: payload.title,
        body: payload.body,
        ...(payload.imageUrl ? { image: payload.imageUrl } : {}),
      },
      data: payload.data,
      android: {
        priority: 'HIGH',
        ttl: `${payload.ttlSeconds}s`,
        ...(payload.collapseKey ? { collapse_key: payload.collapseKey } : {}),
        notification: { channel_id: PUSH_CHANNEL_ID },
      },
    },
  };
}

interface FcmErrorBody {
  error?: {
    status?: string;
    details?: { errorCode?: string; fieldViolations?: unknown }[];
  };
}

/**
 * The code of a failed send and whether the token is dead. Only a token FCM
 * calls unregistered, or names as the invalid field, is deleted: a bad
 * payload must never wipe the device list.
 */
export async function classifyFailure(
  response: Response,
): Promise<{ code: string; invalid: boolean }> {
  let text = '';
  let body: FcmErrorBody = {};
  try {
    text = await response.text();
    body = JSON.parse(text) as FcmErrorBody;
  } catch {
    // Not JSON: the status alone tells.
  }
  const detail = body.error?.details?.find((d) => d.errorCode)?.errorCode;
  const code = detail ?? body.error?.status ?? `HTTP_${response.status}`;
  const invalid =
    code === 'UNREGISTERED' ||
    (code === 'INVALID_ARGUMENT' && text.includes('message.token'));
  return { code, invalid };
}
