import { ConfigService } from '@nestjs/config';
import { SecretRedactor } from './secret-redactor.js';
import { canTransition } from './job-state.js';

const redactor = new SecretRedactor({
  get: (key: string) =>
    key === 'database.url'
      ? 'postgres://u:p@h/db'
      : {
          neon: { apiKey: 'napi_configuredkey123456789' },
          github: { token: 'configured-github-token' },
          storage: { secretAccessKey: 'configured-s3-secret' },
          vercel: {
            deployHookUrl:
              'https://api.vercel.com/v1/integrations/deploy/prj_x/hooksecret',
          },
        },
} as unknown as ConfigService<never, true>);

describe('SecretRedactor', () => {
  it.each([
    'failed: postgresql://neondb_owner:npg_secret@ep-x-pooler.aws.neon.tech/db?sslmode=require',
    'Authorization: Bearer abcdefghijklmnop',
    'token github_pat_11ABCDEFG0123456789abcdefghij',
    'https://b.r2.cloudflarestorage.com/b/k?X-Amz-Algorithm=A&X-Amz-Signature=deadbeefdeadbeef&X-Amz-Credential=AKID%2Fx',
    'PGPASSWORD=hunter2hunter2 pg_dump',
    'configured-github-token was rejected',
    'configured-s3-secret',
    'napi_configuredkey123456789',
    'POST https://api.vercel.com/v1/integrations/deploy/prj_x/hooksecret',
  ])('masks secrets in %s', (text) => {
    const out = redactor.redact(text);
    expect(out).not.toMatch(
      /npg_secret|abcdefghijklmnop|github_pat_11|deadbeef|hunter2|configured-|napi_|hooksecret|AKID/,
    );
    expect(out).toContain('***');
  });

  it('truncates long text', () => {
    expect(redactor.redact('x'.repeat(5000), 100)).toHaveLength(101);
  });
});

describe('job transitions', () => {
  it('only moves forward', () => {
    expect(canTransition('PENDING', 'RUNNING')).toBe(true);
    expect(canTransition('RUNNING', 'COMPLETED')).toBe(true);
    expect(canTransition('COMPLETED', 'RUNNING')).toBe(false);
    expect(canTransition('FAILED', 'COMPLETED')).toBe(false);
    expect(canTransition('RUNNING', 'QUEUED')).toBe(false);
    expect(canTransition('COMPLETED', 'COMPLETED')).toBe(true);
  });
});
