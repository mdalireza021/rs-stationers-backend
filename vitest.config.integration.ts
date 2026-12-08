import { defineConfig } from 'vitest/config';

/**
 * Integration tests: the real AppModule against a throwaway MongoDB replica
 * set (see test/integration/global-setup.ts), for what in-memory fakes cannot
 * show: transactions, unique indexes and concurrent requests.
 */
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    globalSetup: ['./test/integration/global-setup.ts'],
    // Each file gets its own database; set before AppModule loads .env.
    setupFiles: ['reflect-metadata', './test/integration/setup-env.ts'],
    include: ['test/integration/**/*.int-spec.ts'],
    testTimeout: 30_000,
    hookTimeout: 120_000,
    env: {
      NODE_ENV: 'test',
      APP_NAME: 'Rs Stationers',
      API_PREFIX: 'api/v1',
      JWT_SECRET: 'integration-test-secret-of-at-least-32-bytes',
      SWAGGER_ENABLED: 'false',
      CORS_ORIGINS: 'http://localhost:3000',
      WEBSITE_URL: 'https://rsstationers.test',
      // The tests send many requests from one address on purpose.
      RATE_LIMIT_ENABLED: 'false',
      // Email is on; the tests swap the SMTP sender for a recording one.
      SMTP_HOST: 'smtp.rsstationers.test',
      EMAIL_FROM: 'Rs Stationers <no-reply@rsstationers.test>',
      STORE_OWNER_EMAIL: 'owner@rsstationers.test',
      CRON_SECRET: 'integration-cron-secret-32-chars',
    },
  },
});
