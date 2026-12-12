import { presignUrl, signHeaders, signingKey } from './sigv4.js';

const credentials = {
  accessKeyId: 'AKIDEXAMPLE',
  secretAccessKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY',
  region: 'auto',
};

describe('SigV4', () => {
  it('derives the signing key of the AWS documentation example', () => {
    const key = signingKey(
      {
        accessKeyId: 'x',
        secretAccessKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY',
        region: 'us-east-1',
        service: 'iam',
      },
      '20120215',
    );
    expect(key.toString('hex')).toBe(
      'f4780e2d9f65fa895f9c67b32ce1baf0b0d8a43505a000a1a9e090d414db404d',
    );
  });

  it('presigns a path-style URL with the checksum header signed', () => {
    const url = new URL(
      presignUrl({
        method: 'PUT',
        endpoint: 'https://acct.r2.cloudflarestorage.com',
        bucket: 'backups',
        key: 'backups/2026/a b.dump',
        expiresSeconds: 300,
        credentials,
        signedHeaders: { 'x-amz-checksum-sha256': 'abc=' },
        now: new Date('2026-12-12T10:00:00Z'),
      }),
    );
    expect(url.pathname).toBe('/backups/backups/2026/a%20b.dump');
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toBe(
      'host;x-amz-checksum-sha256',
    );
    expect(url.searchParams.get('X-Amz-Expires')).toBe('300');
    expect(url.searchParams.get('X-Amz-Date')).toBe('20261212T100000Z');
    expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('is deterministic and changes with the key', () => {
    const args = {
      method: 'GET' as const,
      endpoint: 'https://s3.example.com',
      bucket: 'b',
      key: 'k',
      expiresSeconds: 60,
      credentials,
      now: new Date('2026-12-12T10:00:00Z'),
    };
    expect(presignUrl(args)).toBe(presignUrl(args));
    expect(presignUrl({ ...args, key: 'other' })).not.toBe(presignUrl(args));
  });

  it('signs a direct request without sending the host header', () => {
    const signed = signHeaders({
      method: 'GET',
      endpoint: 'https://s3.example.com',
      bucket: 'b',
      query: { 'list-type': '2', prefix: 'backups/' },
      credentials,
      now: new Date('2026-12-12T10:00:00Z'),
    });
    expect(signed.url).toBe(
      'https://s3.example.com/b?list-type=2&prefix=backups%2F',
    );
    expect(signed.headers.host).toBeUndefined();
    expect(signed.headers.Authorization).toContain(
      'SignedHeaders=host;x-amz-content-sha256;x-amz-date',
    );
  });
});
