import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { DATABASE } from '../database/database.constants.js';
import type { Database } from '../database/database.module.js';
import { IdSequenceService } from '../database/id-sequence.service.js';
import { applyShippingSeed } from './shipping-seed.js';

/**
 * Inside Dhaka (tk 80) and Outside Dhaka (tk 150), mapped to the districts
 * that have no method yet. Run after the directory seed:
 * `npm run build && npm run db:seed:shipping`. Safe to re-run.
 */
async function seedShipping(): Promise<void> {
  const logger = new Logger('SeedShipping');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  try {
    const { created, mapped } = await applyShippingSeed(
      app.get<Database>(DATABASE, { strict: false }),
      app.get(IdSequenceService, { strict: false }),
    );
    logger.log(
      `Created ${created} shipping methods and mapped ${mapped} districts`,
    );
  } finally {
    await app.close();
  }
}

seedShipping().catch((error: unknown) => {
  new Logger('SeedShipping').error(
    error instanceof Error ? error.message : String(error),
  );
  process.exitCode = 1;
});
