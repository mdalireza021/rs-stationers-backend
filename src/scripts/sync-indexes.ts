import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import { AppModule } from '../app.module.js';
import { RevokedToken } from '../modules/auth/schemas/revoked-token.schema.js';
import { attributeValueKey } from '../modules/catalog/attribute-key.js';
import { Category } from '../modules/catalog/schemas/category.schema.js';
import { Manufacturer } from '../modules/catalog/schemas/manufacturer.schema.js';
import { Product } from '../modules/catalog/schemas/product.schema.js';
import { Counter } from '../database/schemas/counter.schema.js';
import { Customer } from '../modules/customer/schemas/customer.schema.js';
import { City } from '../modules/directory/schemas/city.schema.js';
import { District } from '../modules/directory/schemas/district.schema.js';
import {
  LEGACY_CART_LINE_INDEX,
  ShoppingCartItem,
} from '../modules/shopping-cart/schemas/shopping-cart-item.schema.js';
import { ShoppingCartType } from '../modules/shopping-cart/shopping-cart-type.js';
import { ShippingMethod } from '../modules/shipping/schemas/shipping-method.schema.js';
import { ShippingRate } from '../modules/shipping/schemas/shipping-rate.schema.js';
import { Order } from '../modules/order/schemas/order.schema.js';
import { CartState } from '../modules/discount/schemas/cart-state.schema.js';
import { DiscountUsage } from '../modules/discount/schemas/discount-usage.schema.js';
import { Discount } from '../modules/discount/schemas/discount.schema.js';
import { ActivityLog } from '../modules/activity-log/schemas/activity-log.schema.js';
import { QueuedEmail } from '../modules/email/schemas/queued-email.schema.js';
import { RateLimit } from '../modules/rate-limit/schemas/rate-limit.schema.js';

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
  ShippingMethod.name,
  ShippingRate.name,
  Order.name,
  Discount.name,
  DiscountUsage.name,
  CartState.name,
  RateLimit.name,
  QueuedEmail.name,
  ActivityLog.name,
];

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
 * Drops the cart line index from before wishlists, once its replacement
 * exists: it would stop a product being in a cart and a wishlist at once.
 */
async function dropLegacyCartLineIndex(
  model: Model<ShoppingCartItem>,
  logger: Logger,
): Promise<void> {
  const indexes = (await model.listIndexes()) as { name?: string }[];
  if (indexes.some((index) => index.name === LEGACY_CART_LINE_INDEX)) {
    await model.collection.dropIndex(LEGACY_CART_LINE_INDEX);
    logger.log(`shopping_cart_items: dropped ${LEGACY_CART_LINE_INDEX}`);
  }
}

/**
 * Creates the indexes declared in the schemas. Mongoose builds them
 * automatically only outside production (`autoIndex`), so run this as a
 * release step against production: `npm run build && npm run db:indexes`.
 * It creates missing indexes and drops only indexes a newer one replaced
 * (the cart line index from before wishlists, after marking the lines saved
 * before them as cart lines), and keys attribute combinations saved without a
 * key. It is safe to re-run.
 */
async function syncIndexes(): Promise<void> {
  const logger = new Logger('SyncIndexes');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const cartLines = app.get<Model<ShoppingCartItem>>(
      getModelToken(ShoppingCartItem.name),
      { strict: false },
    );
    await markLegacyCartLines(cartLines, logger);
    await keyLegacyCombinations(
      app.get<Model<Product>>(getModelToken(Product.name), { strict: false }),
      logger,
    );

    for (const name of MODELS) {
      const model = app.get<Model<unknown>>(getModelToken(name), {
        strict: false,
      });
      await model.createIndexes();
      if (name === ShoppingCartItem.name) {
        await dropLegacyCartLineIndex(cartLines, logger);
      }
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
