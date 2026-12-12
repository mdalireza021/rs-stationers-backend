import { parseCloudinaryUrl } from './configuration.js';
import {
  corsOriginsWarning,
  Environment,
  JWT_SECRET_PLACEHOLDER,
  jwtSecretWarning,
  swaggerEnabled,
  validateEnvironment,
} from './validation.schema.js';

describe('validateEnvironment', () => {
  const DATABASE_URL = 'postgres://user:pass@localhost:5432/rs_stationers';
  const JWT_SECRET = 'unit-test-secret';
  const required = { DATABASE_URL, JWT_SECRET };

  it('applies defaults when only the required variables are set', () => {
    const env = validateEnvironment(required);

    expect(env).toMatchObject({
      NODE_ENV: Environment.Development,
      PORT: 3000,
      API_PREFIX: 'api/v1',
      API_VERSION: 1,
      APP_NAME: 'Rs Stationers',
      SWAGGER_PATH: 'api/docs',
      CORS_ORIGINS: '',
      TRUST_PROXY_HOPS: 1,
      RATE_LIMIT_ENABLED: true,
      SMTP_PORT: 587,
      SMTP_SECURE: false,
      CLOUDINARY_FOLDER: 'rs-stationers',
    });
    expect(env.SWAGGER_ENABLED).toBeUndefined();
    expect(env.VERCEL_ENV).toBeUndefined();
    expect(env.SMTP_HOST).toBeUndefined();
    expect(env.CRON_SECRET).toBeUndefined();
    expect(env.CLOUDINARY_URL).toBeUndefined();
  });

  it('converts string values to numbers and booleans', () => {
    const env = validateEnvironment({
      ...required,
      PORT: '8080',
      SWAGGER_ENABLED: 'false',
    });

    expect(env.PORT).toBe(8080);
    expect(env.SWAGGER_ENABLED).toBe(false);
  });

  it('serves Swagger unless told not to, but only when told to in production', () => {
    const swagger = (env: Record<string, string>) =>
      swaggerEnabled(validateEnvironment({ ...required, ...env }));

    expect(swagger({})).toBe(true);
    expect(swagger({ SWAGGER_ENABLED: 'false' })).toBe(false);
    expect(swagger({ NODE_ENV: 'production' })).toBe(false);
    expect(swagger({ NODE_ENV: 'production', SWAGGER_ENABLED: ' ' })).toBe(
      false,
    );
    expect(swagger({ NODE_ENV: 'production', SWAGGER_ENABLED: 'true' })).toBe(
      true,
    );
  });

  it('needs NODE_ENV=production in a Vercel production deployment', () => {
    expect(() =>
      validateEnvironment({ ...required, VERCEL_ENV: 'production' }),
    ).toThrow(
      /NODE_ENV: NODE_ENV must be production in a Vercel production deployment \(VERCEL_ENV=production\), not development/,
    );
    expect(
      validateEnvironment({
        ...required,
        VERCEL_ENV: 'production',
        NODE_ENV: 'production',
      }).VERCEL_ENV,
    ).toBe('production');
    // Preview deployments may run anything.
    expect(
      validateEnvironment({ ...required, VERCEL_ENV: 'preview' }).NODE_ENV,
    ).toBe(Environment.Development);
  });

  it('takes the number of proxies to trust', () => {
    expect(
      validateEnvironment({ ...required, TRUST_PROXY_HOPS: '0' })
        .TRUST_PROXY_HOPS,
    ).toBe(0);
    expect(
      validateEnvironment({ ...required, TRUST_PROXY_HOPS: '2' })
        .TRUST_PROXY_HOPS,
    ).toBe(2);
    expect(() =>
      validateEnvironment({ ...required, TRUST_PROXY_HOPS: 'all' }),
    ).toThrow(/TRUST_PROXY_HOPS must be a whole number/);
    expect(() =>
      validateEnvironment({ ...required, TRUST_PROXY_HOPS: '-1' }),
    ).toThrow(/TRUST_PROXY_HOPS/);
  });

  it('accepts Neon pooled connection strings', () => {
    const uri =
      'postgresql://user:pass@ep-cool-123-pooler.eu-central-1.aws.neon.tech/rs?sslmode=require';
    expect(
      validateEnvironment({ JWT_SECRET, DATABASE_URL: uri }).DATABASE_URL,
    ).toBe(uri);
  });

  it('fails with a message naming every invalid variable', () => {
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'staging',
        PORT: 'abc',
        SWAGGER_ENABLED: 'yes',
      }),
    ).toThrow(
      /NODE_ENV[\s\S]*PORT[\s\S]*DATABASE_URL[\s\S]*JWT_SECRET[\s\S]*SWAGGER_ENABLED/,
    );
  });

  it('rejects a non-Postgres connection string', () => {
    expect(() =>
      validateEnvironment({
        JWT_SECRET,
        DATABASE_URL: 'mongodb://localhost/db',
      }),
    ).toThrow(/DATABASE_URL must be a postgres:\/\/ or postgresql:\/\//);
  });

  it('accepts an http(s) WEBSITE_URL and treats a blank one as unset', () => {
    expect(
      validateEnvironment({ ...required, WEBSITE_URL: 'https://rs.example' })
        .WEBSITE_URL,
    ).toBe('https://rs.example');
    expect(
      validateEnvironment({ ...required, WEBSITE_URL: ' ' }).WEBSITE_URL,
    ).toBeUndefined();
    expect(() =>
      validateEnvironment({ ...required, WEBSITE_URL: 'rs.example' }),
    ).toThrow(/WEBSITE_URL must be an http:\/\/ or https:\/\/ URL/);
  });

  it('requires JWT_SECRET and keeps it exactly as given', () => {
    expect(() => validateEnvironment({ DATABASE_URL })).toThrow(
      /JWT_SECRET: .*JWT_SECRET is required/,
    );
    expect(validateEnvironment(required).JWT_SECRET).toBe(JWT_SECRET);
  });

  it('refuses the .env.example JWT_SECRET in production only', () => {
    const placeholder = { DATABASE_URL, JWT_SECRET: JWT_SECRET_PLACEHOLDER };

    expect(() =>
      validateEnvironment({ ...placeholder, NODE_ENV: 'production' }),
    ).toThrow(/JWT_SECRET: JWT_SECRET is the \.env\.example placeholder/);
    expect(validateEnvironment(placeholder).JWT_SECRET).toBe(
      JWT_SECRET_PLACEHOLDER,
    );
    expect(
      validateEnvironment({ ...required, NODE_ENV: 'production' }).JWT_SECRET,
    ).toBe(JWT_SECRET);
  });

  it('needs a sender address once SMTP is set', () => {
    expect(() =>
      validateEnvironment({ ...required, SMTP_HOST: 'smtp.example.com' }),
    ).toThrow(/EMAIL_FROM is required when SMTP_HOST is set/);
    expect(() =>
      validateEnvironment({
        ...required,
        SMTP_HOST: 'smtp.example.com',
        EMAIL_FROM: 'no address',
      }),
    ).toThrow(/EMAIL_FROM must be an email address/);
    expect(
      validateEnvironment({
        ...required,
        SMTP_HOST: 'smtp.example.com',
        SMTP_PORT: '465',
        SMTP_SECURE: 'true',
        EMAIL_FROM: 'Rs Stationers <no-reply@rs.example>',
      }),
    ).toMatchObject({ SMTP_PORT: 465, SMTP_SECURE: true });
  });

  it('checks the cron secret, the store owner email and the Cloudinary URL', () => {
    expect(() =>
      validateEnvironment({
        ...required,
        CRON_SECRET: 'short',
        STORE_OWNER_EMAIL: 'owner',
        CLOUDINARY_URL: 'https://cloudinary.com',
      }),
    ).toThrow(
      /STORE_OWNER_EMAIL must be an email address[\s\S]*CRON_SECRET must be at least 16 characters[\s\S]*CLOUDINARY_URL must look like/,
    );
  });
});

describe('jwtSecretWarning', () => {
  it('warns about a secret under 32 bytes, counting bytes, not characters', () => {
    expect(jwtSecretWarning('unit-test-secret')).toMatch(
      /^JWT_SECRET is 16 bytes; .*at least 32 random bytes/,
    );
    // 14 characters, 38 bytes in UTF-8.
    expect(jwtSecretWarning('ঢাকা-ঢাকা-ঢাকা')).toBeNull();
    expect(jwtSecretWarning('x'.repeat(32))).toBeNull();
    expect(jwtSecretWarning('x'.repeat(31))).toMatch(/31 bytes/);
  });
});

describe('corsOriginsWarning', () => {
  it('warns about an empty origin list in production only', () => {
    expect(corsOriginsWarning(true, [])).toMatch(/^CORS_ORIGINS is empty/);
    expect(corsOriginsWarning(true, ['https://rs.example'])).toBeNull();
    expect(corsOriginsWarning(false, [])).toBeNull();
  });
});

describe('parseCloudinaryUrl', () => {
  it('reads the key, the secret and the cloud name', () => {
    expect(
      parseCloudinaryUrl('cloudinary://1234:s3cr%2Ft@rs-cloud', 'shop'),
    ).toEqual({
      cloudName: 'rs-cloud',
      apiKey: '1234',
      apiSecret: 's3cr/t',
      folder: 'shop',
    });
  });
});

describe('system management variables', () => {
  const base = {
    DATABASE_URL: 'postgres://user:pass@localhost:5432/rs_stationers',
    JWT_SECRET: 'unit-test-secret',
  };

  it('is off, with every integration absent, by default', () => {
    expect(() => validateEnvironment(base)).not.toThrow();
  });

  it('refuses a half-set integration group and names the missing variables', () => {
    expect(() => validateEnvironment({ ...base, NEON_API_KEY: 'key' })).toThrow(
      /Neon: set all of .*missing NEON_PROJECT_ID, NEON_DEV_BRANCH_ID/,
    );
    expect(() =>
      validateEnvironment({ ...base, S3_BUCKET: 'backups' }),
    ).toThrow(/Object storage/);
  });

  it('accepts a complete group', () => {
    expect(() =>
      validateEnvironment({
        ...base,
        NEON_API_KEY: 'key',
        NEON_PROJECT_ID: 'quiet-dew-123456',
        NEON_DEV_BRANCH_ID: 'br-dev-123456',
      }),
    ).not.toThrow();
  });

  it('cannot be switched on in a Vercel production deployment', () => {
    expect(() =>
      validateEnvironment({
        ...base,
        NODE_ENV: 'production',
        VERCEL_ENV: 'production',
        SYSTEM_MANAGEMENT_ENABLED: 'true',
      }),
    ).toThrow(/cannot be on in a Vercel production deployment/);
    expect(() =>
      validateEnvironment({
        ...base,
        VERCEL_ENV: 'preview',
        SYSTEM_MANAGEMENT_ENABLED: 'true',
      }),
    ).not.toThrow();
  });

  it('accepts only a Vercel deploy hook URL', () => {
    expect(() =>
      validateEnvironment({
        ...base,
        VERCEL_DEPLOY_HOOK_URL: 'https://evil.example.com/hook',
      }),
    ).toThrow(/VERCEL_DEPLOY_HOOK_URL/);
    expect(() =>
      validateEnvironment({
        ...base,
        VERCEL_DEPLOY_HOOK_URL:
          'https://api.vercel.com/v1/integrations/deploy/prj_abc/hash123',
      }),
    ).not.toThrow();
  });
});
