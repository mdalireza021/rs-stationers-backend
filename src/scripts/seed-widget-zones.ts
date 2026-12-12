import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { DEFAULT_ZONES } from '../modules/widget-zone/default-zones.js';
import { WidgetZoneAdminService } from '../modules/widget-zone/widget-zone-admin.service.js';

/**
 * Adds the starter widget zones (Featured Products, Best Sellers, ...) that are
 * missing. Never changes or removes existing ones, so it is safe against
 * production and safe to re-run: `npm run build && npm run db:seed:widget-zones`.
 */
async function seedWidgetZones(): Promise<void> {
  const logger = new Logger('SeedWidgetZones');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  try {
    const added = await app
      .get(WidgetZoneAdminService, { strict: false })
      .insertMissingDefaults();
    logger.log(
      `Added ${added.length} of ${DEFAULT_ZONES.length} widget zones${added.length > 0 ? ` (${added.join(', ')})` : ''}; the rest already existed`,
    );
  } finally {
    await app.close();
  }
}

seedWidgetZones().catch((error: unknown) => {
  new Logger('SeedWidgetZones').error(
    error instanceof Error ? error.message : String(error),
  );
  process.exitCode = 1;
});
