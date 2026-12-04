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
    bufferLogs: true,
  });
  const { port, apiPrefix, name } = configureApp(app);

  await app.listen(port);
  Logger.log(
    `${name} API listening on port ${port} (prefix /${apiPrefix})`,
    'Bootstrap',
  );
}

await bootstrap();
