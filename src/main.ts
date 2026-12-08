import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';

/**
 * Entry point for local runs and for Vercel, which detects `src/main.ts` and
 * runs the listening Nest application as a single Vercel Function.
 */
async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    // Not `bufferLogs: true`: on Vercel it kept the function from ever starting.
    bufferLogs: false,
  });
  const { port, apiPrefix, name } = configureApp(app);

  await app.listen(port);
  Logger.log(
    `${name} API listening on port ${port} (prefix /${apiPrefix})`,
    'Bootstrap',
  );
}

// Not a top-level `await`: Vercel's Node loader does not wait for one, and a
// failed start must be logged (the buffered Nest logs are lost on a crash).
bootstrap().catch((error: unknown) => {
  Logger.error(
    error instanceof Error ? (error.stack ?? error.message) : String(error),
    undefined,
    'Bootstrap',
  );
  process.exit(1);
});
