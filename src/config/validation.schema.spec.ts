import { parseCloudinaryUrl } from './configuration.js';
import {
  Environment,
  JWT_SECRET_PLACEHOLDER,
  jwtSecretWarning,
  validateEnvironment,
} from './validation.schema.js';

describe('validateEnvironment', () => {
  const MONGODB_URI = 'mongodb://localhost:27017/rs_stationers';
  const JWT_SECRET = 'unit-test-secret';
  const required = { MONGODB_URI, JWT_SECRET };

  it('applies defaults when only the required variables are set', () => {
    const env = validateEnvironment(required);

    expect(env).toMatchObject({
      NODE_ENV: Environment.Development,
      PORT: 3000,
      API_PREFIX: 'api/v1',
      API_VERSION: 1,
      APP_NAME: 'Rs Stationers',
      SWAGGER_ENABLED: true,
      SWAGGER_PATH: 'api/docs',
      CORS_ORIGINS: '',
      RATE_LIMIT_ENABLED: true,
      SMTP_PORT: 587,
      SMTP_SECURE: false,
      CLOUDINARY_FOLDER: 'rs-stationers',
    });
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

  it('accepts MongoDB Atlas SRV connection strings', () => {
    const uri =
      'mongodb+srv://user:pass@cluster0.example.mongodb.net/rs?retryWrites=true';
    expect(
      validateEnvironment({ JWT_SECRET, MONGODB_URI: uri }).MONGODB_URI,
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
      /NODE_ENV[\s\S]*PORT[\s\S]*MONGODB_URI[\s\S]*JWT_SECRET[\s\S]*SWAGGER_ENABLED/,
    );
  });

  it('rejects a non-MongoDB connection string', () => {
    expect(() =>
      validateEnvironment({
        JWT_SECRET,
        MONGODB_URI: 'postgres://localhost/db',
      }),
    ).toThrow(/MONGODB_URI must be a mongodb:\/\/ or mongodb\+srv:\/\//);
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
    expect(() => validateEnvironment({ MONGODB_URI })).toThrow(
      /JWT_SECRET: .*JWT_SECRET is required/,
    );
    expect(validateEnvironment(required).JWT_SECRET).toBe(JWT_SECRET);
  });

  it('refuses the .env.example JWT_SECRET in production only', () => {
    const placeholder = { MONGODB_URI, JWT_SECRET: JWT_SECRET_PLACEHOLDER };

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
