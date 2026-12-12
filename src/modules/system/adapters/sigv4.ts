import { createHash, createHmac } from 'node:crypto';

/** SigV4 for S3-compatible storage (Cloudflare R2, AWS S3), with no dependency. */
export interface SigV4Credentials {
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
  service?: string;
}

const hmac = (key: Buffer | string, data: string): Buffer =>
  createHmac('sha256', key).update(data).digest();
export const sha256Hex = (data: string | Buffer): string =>
  createHash('sha256').update(data).digest('hex');

/** RFC 3986 encoding S3 expects; `/` kept for paths. */
export const uriEncode = (value: string, keepSlash = false): string =>
  encodeURIComponent(value)
    .replace(
      /[!'()*]/g,
      (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
    )
    .replace(/%2F/g, keepSlash ? '/' : '%2F');

const stamp = (date: Date) => {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return { amzDate: iso, day: iso.slice(0, 8) };
};

export const signingKey = (c: SigV4Credentials, day: string): Buffer =>
  hmac(
    hmac(
      hmac(hmac(`AWS4${c.secretAccessKey}`, day), c.region),
      c.service ?? 's3',
    ),
    'aws4_request',
  );

const canonicalQuery = (query: Record<string, string>): string =>
  Object.entries(query)
    .map(([k, v]) => [uriEncode(k), uriEncode(v)] as const)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');

/** A presigned URL (query-string auth). `signedHeaders` must be sent unchanged by the caller. */
export function presignUrl(args: {
  method: 'GET' | 'PUT' | 'HEAD' | 'DELETE';
  endpoint: string;
  bucket: string;
  key: string;
  expiresSeconds: number;
  credentials: SigV4Credentials;
  /** Headers the caller will send and that must be part of the signature. */
  signedHeaders?: Record<string, string>;
  responseContentDisposition?: string;
  now?: Date;
}): string {
  const { amzDate, day } = stamp(args.now ?? new Date());
  const url = new URL(args.endpoint);
  const path = `/${uriEncode(args.bucket)}/${uriEncode(args.key, true)}`;
  const headers: Record<string, string> = {
    host: url.host,
    ...Object.fromEntries(
      Object.entries(args.signedHeaders ?? {}).map(([k, v]) => [
        k.toLowerCase(),
        v.trim(),
      ]),
    ),
  };
  const names = Object.keys(headers).sort();
  const scope = `${day}/${args.credentials.region}/s3/aws4_request`;
  const query: Record<string, string> = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${args.credentials.accessKeyId}/${scope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(args.expiresSeconds),
    'X-Amz-SignedHeaders': names.join(';'),
  };
  if (args.responseContentDisposition) {
    query['response-content-disposition'] = args.responseContentDisposition;
  }
  const canonical = [
    args.method,
    path,
    canonicalQuery(query),
    names.map((n) => `${n}:${headers[n]}\n`).join(''),
    names.join(';'),
    'UNSIGNED-PAYLOAD',
  ].join('\n');
  const toSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    sha256Hex(canonical),
  ].join('\n');
  const signature = createHmac('sha256', signingKey(args.credentials, day))
    .update(toSign)
    .digest('hex');
  return `${url.origin}${path}?${canonicalQuery(query)}&X-Amz-Signature=${signature}`;
}

/** Headers (Authorization etc.) for a direct request the server makes itself. */
export function signHeaders(args: {
  method: string;
  endpoint: string;
  bucket: string;
  key?: string;
  query?: Record<string, string>;
  body?: string | Buffer;
  extraHeaders?: Record<string, string>;
  credentials: SigV4Credentials;
  now?: Date;
}): { url: string; headers: Record<string, string> } {
  const { amzDate, day } = stamp(args.now ?? new Date());
  const url = new URL(args.endpoint);
  const path = `/${uriEncode(args.bucket)}${args.key ? `/${uriEncode(args.key, true)}` : ''}`;
  const payloadHash = sha256Hex(args.body ?? '');
  const headers: Record<string, string> = {
    host: url.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
    ...Object.fromEntries(
      Object.entries(args.extraHeaders ?? {}).map(([k, v]) => [
        k.toLowerCase(),
        v.trim(),
      ]),
    ),
  };
  const names = Object.keys(headers).sort();
  const scope = `${day}/${args.credentials.region}/s3/aws4_request`;
  const query = canonicalQuery(args.query ?? {});
  const canonical = [
    args.method,
    path,
    query,
    names.map((n) => `${n}:${headers[n]}\n`).join(''),
    names.join(';'),
    payloadHash,
  ].join('\n');
  const toSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    sha256Hex(canonical),
  ].join('\n');
  const signature = createHmac('sha256', signingKey(args.credentials, day))
    .update(toSign)
    .digest('hex');
  const { host: _host, ...send } = headers;
  void _host;
  return {
    url: `${url.origin}${path}${query ? `?${query}` : ''}`,
    headers: {
      ...send,
      Authorization: `AWS4-HMAC-SHA256 Credential=${args.credentials.accessKeyId}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}`,
    },
  };
}
