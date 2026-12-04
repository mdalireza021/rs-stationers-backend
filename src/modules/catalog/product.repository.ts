import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { Product } from './schemas/product.schema.js';

/** MongoDB access for products. Returns plain objects, not documents. */
@Injectable()
export class ProductRepository {
  constructor(
    @InjectModel(Product.name) private readonly products: Model<Product>,
  ) {}

  /** The product with this id, or null when there is none or it is hidden. */
  findPublished(productId: number): Promise<Product | null> {
    return this.products
      .findOne({ productId, published: true })
      .lean<Product>()
      .exec();
  }
}
