import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    // Nest loads reflect-metadata at runtime; tests that import decorated
    // classes without Nest need it too.
    setupFiles: ['reflect-metadata'],
    include: ['**/*.e2e-spec.ts'],
    // Deterministic configuration for the e2e suite, independent of a local .env.
    env: {
      NODE_ENV: 'test',
      APP_NAME: 'Rs Stationers',
      API_PREFIX: 'api/v1',
      MONGODB_URI: 'mongodb://localhost:27017/rs_stationers_test',
      JWT_SECRET: 'e2e-test-secret-that-is-at-least-32-bytes-long',
      SWAGGER_ENABLED: 'true',
      SWAGGER_PATH: 'api/docs',
      CORS_ORIGINS: 'http://localhost:3000,http://localhost:3001',
      WEBSITE_URL: 'https://rsstationers.test',
    },
  },
});
