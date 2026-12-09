import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { DATABASE } from '../../database/database.constants.js';
import type { Database } from '../../database/database.module.js';
import { orders } from '../../database/schema/order.js';
import { CategoryRepository } from '../catalog/category.repository.js';
import { ManufacturerRepository } from '../catalog/manufacturer.repository.js';
import { ProductRepository } from '../catalog/product.repository.js';
import {
  itemErrors,
  NotificationType,
  notificationTypeLabel,
  type PushItem,
} from './notification-type.js';

/** Checks that the item a push opens fits its type and exists. */
@Injectable()
export class PushItemResolver {
  constructor(
    private readonly products: ProductRepository,
    private readonly categories: CategoryRepository,
    private readonly manufacturers: ManufacturerRepository,
    @Inject(DATABASE) private readonly db: Database,
  ) {}

  /** Every reason the item cannot be used; empty when it can. */
  async problems(item: PushItem): Promise<string[]> {
    const errors = itemErrors(item);
    if (errors.length > 0 || item.itemId === null) return errors;
    return (await this.exists(item.itemType, item.itemId))
      ? []
      : [
          `itemId: there is no ${notificationTypeLabel(item.itemType).toLowerCase()} ${item.itemId}`,
        ];
  }

  private async exists(type: NotificationType, id: number): Promise<boolean> {
    switch (type) {
      case NotificationType.Product:
        return (await this.products.existingIds([id])).has(id);
      case NotificationType.Category:
        return (await this.categories.findById(id)) !== null;
      case NotificationType.Manufacturer:
        return (await this.manufacturers.findById(id)) !== null;
      case NotificationType.Order: {
        const [row] = await this.db
          .select({ id: orders.orderId })
          .from(orders)
          .where(eq(orders.orderId, id));
        return row !== undefined;
      }
      default:
        return true;
    }
  }
}
