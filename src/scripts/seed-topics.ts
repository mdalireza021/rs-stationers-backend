import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { DEFAULT_TOPICS } from '../modules/topic/default-topics.js';
import { TopicAdminService } from '../modules/topic/topic-admin.service.js';

/**
 * Adds the default system topics (About us, privacy notice, ...) that are
 * missing. Never changes or removes existing ones, so it is safe against
 * production and safe to re-run: `npm run build && npm run db:seed:topics`.
 */
async function seedTopics(): Promise<void> {
  const logger = new Logger('SeedTopics');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  try {
    const added = await app
      .get(TopicAdminService, { strict: false })
      .insertMissingDefaults();
    logger.log(
      `Added ${added.length} of ${DEFAULT_TOPICS.length} system topics${added.length > 0 ? ` (${added.join(', ')})` : ''}; the rest already existed`,
    );
  } finally {
    await app.close();
  }
}

seedTopics().catch((error: unknown) => {
  new Logger('SeedTopics').error(
    error instanceof Error ? error.message : String(error),
  );
  process.exitCode = 1;
});
