import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { Product } from './schemas/product.schema.js';

/**
 * MongoDB access for products. Returns plain objects, not documents. Reads
 * load full documents rather than lean ones, so schema defaults fill in
 * fields a stored product lacks (e.g. one added by hand without
 * `combinations`).
 */
@Injectable()
export class ProductRepository {
  constructor(
    @InjectModel(Product.name) private readonly products: Model<Product>,
  ) {}

  /** The product with this id, or null when there is none or it is hidden. */
  async findPublished(productId: number): Promise<Product | null> {
    const product = await this.products
      .findOne({ productId, published: true })
      .exec();
    return product ? product.toObject<Product>() : null;
  }

  /** The published products among these ids, in no particular order. */
  async findPublishedByIds(productIds: readonly number[]): Promise<Product[]> {
    if (productIds.length === 0) return [];
    const products = await this.products
      .find({ productId: { $in: [...new Set(productIds)] }, published: true })
      .exec();
    return products.map((product) => product.toObject<Product>());
  }
}
