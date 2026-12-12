import { Injectable } from '@nestjs/common';
import { PRESIGN_TTL_SECONDS } from '../system.constants.js';
import { SecretRedactor } from '../secret-redactor.js';
import { SystemSettings } from '../system-settings.js';
import { SystemErrorCode, SystemException } from '../system.errors.js';
import { presignUrl, signHeaders } from './sigv4.js';

export interface StoredObject {
  size: number;
  /** Hex SHA-256 the storage computed at upload, when it keeps one. */
  sha256: string | null;
  lastModified: Date | null;
}

export interface PresignedRequest {
  url: string;
  method: 'PUT' | 'GET';
  /** Headers the client must send exactly as given. */
  headers: Record<string, string>;
  expiresAt: Date;
}

/** Private S3-compatible bucket. Nothing in it is ever public. */
export abstract class ObjectStorage {
  /**
   * A one-object upload URL. With `sha256Hex` the storage itself rejects a
   * body that does not match (x-amz-checksum-sha256).
   */
  abstract presignUpload(
    key: string,
    options: { sha256Hex?: string },
  ): PresignedRequest;
  abstract presignDownload(key: string, filename: string): PresignedRequest;
  abstract head(key: string): Promise<StoredObject | null>;
  abstract readRange(
    key: string,
    from: number,
    to: number,
  ): Promise<Buffer | null>;
  abstract putText(
    key: string,
    body: string,
    contentType?: string,
  ): Promise<void>;
  abstract getText(key: string): Promise<string | null>;
  abstract delete(key: string): Promise<void>;
  /** Keys under `prefix` (at most `limit`). */
  abstract listKeys(prefix: string, limit: number): Promise<string[]>;
  /** Total bytes and count of objects under `prefix`. */
  abstract usage(prefix: string): Promise<{ bytes: number; objects: number }>;
}

const toBase64 = (hex: string): string =>
  Buffer.from(hex, 'hex').toString('base64');
const toHex = (b64: string): string =>
  Buffer.from(b64, 'base64').toString('hex');

@Injectable()
export class S3ObjectStorage extends ObjectStorage {
  constructor(
    private readonly settings: SystemSettings,
    private readonly redactor: SecretRedactor,
  ) {
    super();
  }

  presignUpload(
    key: string,
    options: { sha256Hex?: string },
  ): PresignedRequest {
    const s = this.settings.requireStorage();
    const headers: Record<string, string> = options.sha256Hex
      ? { 'x-amz-checksum-sha256': toBase64(options.sha256Hex) }
      : {};
    const url = presignUrl({
      method: 'PUT',
      endpoint: s.endpoint,
      bucket: s.bucket,
      key,
      expiresSeconds: PRESIGN_TTL_SECONDS,
      credentials: s,
      signedHeaders: headers,
    });
    return {
      url,
      method: 'PUT',
      headers: { ...headers, 'Content-Type': 'application/octet-stream' },
      expiresAt: new Date(Date.now() + PRESIGN_TTL_SECONDS * 1000),
    };
  }

  presignDownload(key: string, filename: string): PresignedRequest {
    const s = this.settings.requireStorage();
    const safe = filename.replace(/[^A-Za-z0-9._-]/g, '_');
    const url = presignUrl({
      method: 'GET',
      endpoint: s.endpoint,
      bucket: s.bucket,
      key,
      expiresSeconds: PRESIGN_TTL_SECONDS,
      credentials: s,
      responseContentDisposition: `attachment; filename="${safe}"`,
    });
    return {
      url,
      method: 'GET',
      headers: {},
      expiresAt: new Date(Date.now() + PRESIGN_TTL_SECONDS * 1000),
    };
  }

  async head(key: string): Promise<StoredObject | null> {
    const res = await this.send('HEAD', key, {
      extraHeaders: { 'x-amz-checksum-mode': 'ENABLED' },
    });
    if (res.status === 404) return null;
    this.ok(res, 'HEAD');
    const checksum = res.headers.get('x-amz-checksum-sha256');
    const modified = res.headers.get('last-modified');
    return {
      size: Number(res.headers.get('content-length') ?? 0),
      sha256: checksum ? toHex(checksum) : null,
      lastModified: modified ? new Date(modified) : null,
    };
  }

  async readRange(
    key: string,
    from: number,
    to: number,
  ): Promise<Buffer | null> {
    const res = await this.send('GET', key, {
      extraHeaders: { range: `bytes=${from}-${to}` },
    });
    if (res.status === 404) return null;
    this.ok(res, 'GET');
    return Buffer.from(await res.arrayBuffer());
  }

  async putText(key: string, body: string, contentType = 'application/json') {
    const res = await this.send('PUT', key, {
      body,
      extraHeaders: { 'content-type': contentType },
    });
    this.ok(res, 'PUT');
  }

  async getText(key: string): Promise<string | null> {
    const res = await this.send('GET', key);
    if (res.status === 404) return null;
    this.ok(res, 'GET');
    return res.text();
  }

  async delete(key: string): Promise<void> {
    const res = await this.send('DELETE', key);
    if (res.status !== 404) this.ok(res, 'DELETE');
  }

  async listKeys(prefix: string, limit: number): Promise<string[]> {
    const keys: string[] = [];
    let token: string | undefined;
    while (keys.length < limit) {
      const query: Record<string, string> = { 'list-type': '2', prefix };
      if (token) query['continuation-token'] = token;
      const res = await this.send('GET', undefined, { query });
      this.ok(res, 'LIST');
      const xml = await res.text();
      for (const m of xml.matchAll(/<Key>([^<]+)<\/Key>/g)) keys.push(m[1]);
      token = /<NextContinuationToken>([^<]+)</.exec(xml)?.[1];
      if (!token) break;
    }
    return keys.slice(0, limit);
  }

  async usage(prefix: string): Promise<{ bytes: number; objects: number }> {
    let bytes = 0;
    let objects = 0;
    let token: string | undefined;
    for (let page = 0; page < 100; page++) {
      const query: Record<string, string> = { 'list-type': '2', prefix };
      if (token) query['continuation-token'] = token;
      const res = await this.send('GET', undefined, { query });
      this.ok(res, 'LIST');
      const xml = await res.text();
      for (const m of xml.matchAll(/<Size>(\d+)<\/Size>/g)) {
        bytes += Number(m[1]);
        objects += 1;
      }
      token = /<NextContinuationToken>([^<]+)</.exec(xml)?.[1];
      if (!token) break;
    }
    return { bytes, objects };
  }

  private async send(
    method: string,
    key?: string,
    options: {
      body?: string;
      query?: Record<string, string>;
      extraHeaders?: Record<string, string>;
    } = {},
  ): Promise<Response> {
    const s = this.settings.requireStorage();
    const { url, headers } = signHeaders({
      method,
      endpoint: s.endpoint,
      bucket: s.bucket,
      key,
      query: options.query,
      body: options.body,
      extraHeaders: options.extraHeaders,
      credentials: s,
    });
    try {
      return await fetch(url, {
        method,
        headers,
        body: options.body,
        signal: AbortSignal.timeout(20_000),
      });
    } catch (error) {
      throw new SystemException(
        SystemErrorCode.Upstream,
        `Object storage request failed: ${this.redactor.describe(error)}`,
      );
    }
  }

  private ok(res: Response, what: string): void {
    if (!res.ok && res.status !== 206) {
      throw new SystemException(
        SystemErrorCode.Upstream,
        `Object storage ${what} answered ${res.status}`,
      );
    }
  }
}
