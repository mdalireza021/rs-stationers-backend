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
      DATABASE_URL: 'postgresql://localhost:5432/rs_stationers_test',
      JWT_SECRET: 'e2e-test-secret-that-is-at-least-32-bytes-long',
      SWAGGER_ENABLED: 'true',
      SWAGGER_PATH: 'api/docs',
      CORS_ORIGINS: 'http://localhost:3000,http://localhost:3001',
      WEBSITE_URL: 'https://rsstationers.test',
      // Email is on; the suite swaps the SMTP sender for a recording fake.
      SMTP_HOST: 'smtp.rsstationers.test',
      EMAIL_FROM: 'Rs Stationers <no-reply@rsstationers.test>',
      STORE_OWNER_EMAIL: 'owner@rsstationers.test',
      CRON_SECRET: 'e2e-cron-secret-of-32-characters',
    },
  },
});
