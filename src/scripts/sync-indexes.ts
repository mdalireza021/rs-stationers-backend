import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import { AppModule } from '../app.module.js';
import { attributeValueKey } from '../modules/catalog/attribute-key.js';
import { Product } from '../modules/catalog/schemas/product.schema.js';
import {
  Order,
  REPLACED_ORDER_INDEXES,
} from '../modules/order/schemas/order.schema.js';
import {
  LEGACY_CART_LINE_INDEX,
  ShoppingCartItem,
} from '../modules/shopping-cart/schemas/shopping-cart-item.schema.js';
import { ShoppingCartType } from '../modules/shopping-cart/shopping-cart-type.js';
import {
  type IndexSyncTarget,
  indexSyncSummary,
  syncIndexesOf,
} from './index-sync.js';
import { INDEXED_MODELS } from './indexed-models.js';

/**
 * Readies cart lines saved before wishlists existed: they become cart lines,
 * so the cart finds them. Run before the new line index is built.
 */
async function markLegacyCartLines(
  model: Model<ShoppingCartItem>,
  logger: Logger,
): Promise<void> {
  const { modifiedCount } = await model
    .updateMany(
      { shoppingCartType: { $exists: false } },
      { $set: { shoppingCartType: ShoppingCartType.ShoppingCart } },
    )
    .exec();
  if (modifiedCount > 0) {
    logger.log(
      `shopping_cart_items: ${modifiedCount} lines marked as cart lines`,
    );
  }
}

/**
 * Keys the attribute combinations saved without an `attributesKey` (before
 * keys existed, or written without validation). Placing an order takes stock
 * from a combination by its key, so an unkeyed one could never be ordered.
 */
async function keyLegacyCombinations(
  model: Model<Product>,
  logger: Logger,
): Promise<void> {
  const products = await model
    .find(
      {
        combinations: {
          $elemMatch: {
            $or: [{ attributesKey: { $exists: false } }, { attributesKey: '' }],
          },
        },
      },
      { combinations: 1 },
    )
    .lean<(Pick<Product, 'combinations'> & { _id: Types.ObjectId })[]>()
    .exec();
  for (const product of products) {
    const keys = Object.fromEntries(
      product.combinations.map((combination, index) => [
        `combinations.${index}.attributesKey`,
        attributeValueKey(combination.attributes),
      ]),
    );
    await model.updateOne({ _id: product._id }, { $set: keys }).exec();
  }
  if (products.length > 0) {
    logger.log(
      `products: keyed the combinations of ${products.length} products`,
    );
  }
}

/**
 * Creates the indexes declared in the schemas. Mongoose builds them
 * automatically only outside production (`autoIndex`), so run this as a
 * release step against production: `npm run build && npm run db:indexes`.
 * It creates missing indexes and drops only indexes a newer one replaced
 * (the cart line index from before wishlists, after marking the lines saved
 * before them as cart lines, and the order list indexes without `orderId`),
 * and keys attribute combinations saved without a key. A collection that
 * fails does not stop the others; the run ends with a summary and exits 1
 * if any failed. It is safe to re-run.
 */
async function syncIndexes(): Promise<void> {
  const logger = new Logger('SyncIndexes');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const modelOf = <T>(name: string) =>
      app.get<Model<T>>(getModelToken(name), { strict: false });
    const extra: Record<string, Omit<IndexSyncTarget, 'model'>> = {
      [ShoppingCartItem.name]: {
        prepare: () =>
          markLegacyCartLines(
            modelOf<ShoppingCartItem>(ShoppingCartItem.name),
            logger,
          ),
        replaced: [LEGACY_CART_LINE_INDEX],
      },
      [Product.name]: {
        prepare: () =>
          keyLegacyCombinations(modelOf<Product>(Product.name), logger),
      },
      [Order.name]: { replaced: REPLACED_ORDER_INDEXES },
    };

    const results = await syncIndexesOf(
      INDEXED_MODELS.map((name) => ({
        model: modelOf<unknown>(name),
        ...extra[name],
      })),
      logger,
    );
    const summary = indexSyncSummary(results);
    if (results.some((result) => 'error' in result)) {
      logger.error(summary);
      process.exitCode = 1;
    } else {
      logger.log(summary);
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
