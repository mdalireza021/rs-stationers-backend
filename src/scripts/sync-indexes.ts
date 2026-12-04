import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { AppModule } from '../app.module.js';
import { RevokedToken } from '../modules/auth/schemas/revoked-token.schema.js';
import { Category } from '../modules/catalog/schemas/category.schema.js';
import { Manufacturer } from '../modules/catalog/schemas/manufacturer.schema.js';
import { Product } from '../modules/catalog/schemas/product.schema.js';
import { Counter } from '../database/schemas/counter.schema.js';
import { Customer } from '../modules/customer/schemas/customer.schema.js';
import { City } from '../modules/directory/schemas/city.schema.js';
import { District } from '../modules/directory/schemas/district.schema.js';
import { ShoppingCartItem } from '../modules/shopping-cart/schemas/shopping-cart-item.schema.js';

/** Models whose schema indexes must exist: unique keys, TTL expiry and catalog search. */
const MODELS = [
  Customer.name,
  Counter.name,
  RevokedToken.name,
  Product.name,
  Manufacturer.name,
  Category.name,
  ShoppingCartItem.name,
  District.name,
  City.name,
];

/**
 * Creates the indexes declared in the schemas. Mongoose builds them
 * automatically only outside production (`autoIndex`), so run this as a
 * release step against production: `npm run build && npm run db:indexes`.
 * It only creates missing indexes, never drops any, and is safe to re-run.
 */
async function syncIndexes(): Promise<void> {
  const logger = new Logger('SyncIndexes');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    for (const name of MODELS) {
      const model = app.get<Model<unknown>>(getModelToken(name), {
        strict: false,
      });
      await model.createIndexes();
      const indexes = (await model.listIndexes()) as { name?: string }[];
      logger.log(
        `${model.collection.collectionName}: ${indexes.map((index) => index.name).join(', ')}`,
      );
    }
  } finally {
    await app.close();
  }
}

syncIndexes().catch((error: unknown) => {
  new Logger('SyncIndexes').error(
    error instanceof Error ? error.message : String(error),
  );
  process.exitCode = 1;
});
