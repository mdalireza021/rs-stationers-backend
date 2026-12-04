import { Environment, validateEnvironment } from './validation.schema.js';

describe('validateEnvironment', () => {
  const MONGODB_URI = 'mongodb://localhost:27017/rs_stationers';

  it('applies defaults when only MONGODB_URI is set', () => {
    const env = validateEnvironment({ MONGODB_URI });

    expect(env).toMatchObject({
      NODE_ENV: Environment.Development,
      PORT: 3000,
      API_PREFIX: 'api/v1',
      API_VERSION: 1,
      APP_NAME: 'Rs Stationers',
      SWAGGER_ENABLED: true,
      SWAGGER_PATH: 'api/docs',
      CORS_ORIGINS: '',
    });
  });

  it('converts string values to numbers and booleans', () => {
    const env = validateEnvironment({
      MONGODB_URI,
      PORT: '8080',
      SWAGGER_ENABLED: 'false',
    });

    expect(env.PORT).toBe(8080);
    expect(env.SWAGGER_ENABLED).toBe(false);
  });

  it('accepts MongoDB Atlas SRV connection strings', () => {
    const uri =
      'mongodb+srv://user:pass@cluster0.example.mongodb.net/rs?retryWrites=true';
    expect(validateEnvironment({ MONGODB_URI: uri }).MONGODB_URI).toBe(uri);
  });

  it('fails with a message naming every invalid variable', () => {
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'staging',
        PORT: 'abc',
        SWAGGER_ENABLED: 'yes',
      }),
    ).toThrow(/NODE_ENV[\s\S]*PORT[\s\S]*MONGODB_URI[\s\S]*SWAGGER_ENABLED/);
  });

  it('rejects a non-MongoDB connection string', () => {
    expect(() =>
      validateEnvironment({ MONGODB_URI: 'postgres://localhost/db' }),
    ).toThrow(/MONGODB_URI must be a mongodb:\/\/ or mongodb\+srv:\/\//);
  });
});
