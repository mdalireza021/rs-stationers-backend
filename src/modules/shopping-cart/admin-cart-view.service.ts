import { BadRequestException, Injectable } from '@nestjs/common';
import { totalPages } from '../../common/paging.js';
import { VALIDATION_ERROR_MESSAGE } from '../../shared/constants/app.constants.js';
import { CatalogLineRepository } from '../catalog-lines/catalog-line.repository.js';
import { roundMoney } from '../catalog/price.formatter.js';
import { ProductRepository } from '../catalog/product.repository.js';
import { ProductVariantResolver } from '../catalog/product-variant.resolver.js';
import { customerNotFound } from '../customer/customer-admin.errors.js';
import {
  type CustomerContact,
  CustomerRepository,
} from '../customer/customer.repository.js';
import { toCartItemDto, toVariantCartItemDto } from './cart.mapper.js';
import type {
  AdminCartLineDto,
  AdminCartListQueryDto,
  AdminCartOwnerDto,
  AdminCartOwnerPageDto,
} from './dto/admin-shopping-cart.dto.js';
import type { ShoppingCartType } from './shopping-cart-type.js';
import {
  type CartOwnerList,
  ShoppingCartRepository,
} from './shopping-cart.repository.js';

/**
 * A guest's device id, shortened for display. The full id is the guest's
 * key to their cart (it is the `deviceId` header), so the admin API never
 * shows it.
 */
export function deviceIdHint(deviceId: string | null): string | null {
  if (!deviceId) return null;
  return deviceId.length <= 8
    ? '…'
    : `${deviceId.slice(0, 4)}…${deviceId.slice(-4)}`;
}

/**
 * Current shopping carts and wishlists for administrators, as nopCommerce's
 * "Current shopping carts and wishlists": who has what, priced as it would be
 * now, before discounts (coupons and customer discounts depend on the
 * shopper and change at checkout).
 */
@Injectable()
export class AdminCartViewService {
  constructor(
    private readonly cart: ShoppingCartRepository,
    private readonly products: ProductRepository,
    private readonly variants: ProductVariantResolver,
    private readonly customers: CustomerRepository,
    private readonly catalog: CatalogLineRepository,
  ) {}

  /**
   * A page of lists, one per owner, most recently changed first.
   * @throws BadRequestException for a customer id with `ownerType=guest`.
   */
  async list(query: AdminCartListQueryDto): Promise<AdminCartOwnerPageDto> {
    if (query.customerId !== undefined && query.ownerType === 'guest') {
      throw new BadRequestException({
        message: VALIDATION_ERROR_MESSAGE,
        errors: ['customerId names a customer; leave out ownerType=guest'],
      });
    }
    const page = { pageNumber: query.pageNumber, pageSize: query.pageSize };
    const { items, totalCount } = await this.cart.findOwnerPage(
      {
        type: query.shoppingCartType,
        ownerType: query.ownerType,
        customerId: query.customerId,
        productId: query.productId,
        updatedFrom: query.updatedFrom,
        updatedTo: query.updatedTo,
      },
      page,
    );
    return {
      items: await this.describe(items),
      ...page,
      totalCount,
      totalPages: totalPages(totalCount, page.pageSize),
    };
  }

  /**
   * A customer's cart or wishlist, empty when they have none.
   * @throws NotFoundException when there is no such customer.
   */
  async forCustomer(
    customerId: number,
    type: ShoppingCartType,
  ): Promise<AdminCartOwnerDto> {
    const customer = await this.customers.findByCustomerId(customerId);
    if (!customer) throw customerNotFound(customerId);
    const { items } = await this.cart.findOwnerPage(
      { type, customerId },
      { pageNumber: 1, pageSize: 1 },
    );
    const [list] = await this.describe(items);
    return (
      list ?? {
        ...customerFields(customerId, customer),
        deviceIdHint: null,
        lineCount: 0,
        totalQuantity: 0,
        subTotal: 0,
        updatedAt: null,
        lines: [],
      }
    );
  }

  /** The lists priced now, with who owns them. */
  private async describe(lists: CartOwnerList[]): Promise<AdminCartOwnerDto[]> {
    const productIds = [
      ...new Set(lists.flatMap((l) => l.lines.map((line) => line.productId))),
    ];
    const customerIds = lists.flatMap((l) =>
      l.customerId === null ? [] : [l.customerId],
    );
    const [products, contacts] = await Promise.all([
      this.products.findPublishedByIds(productIds),
      this.customers.findContacts(customerIds),
    ]);
    const productById = new Map(products.map((p) => [p.productId, p]));
    const contactById = new Map(contacts.map((c) => [c.customerId, c]));
    const variants = await this.catalog.byRowIds([
      ...new Set(
        lists.flatMap((l) =>
          l.lines.flatMap((line) => line.variantRowId ?? []),
        ),
      ),
    ]);
    const variantById = new Map(variants.map((v) => [v.variantRowId, v]));

    return lists.map((list) => {
      const lines = list.lines.map((line): AdminCartLineDto => {
        const product = productById.get(line.productId) ?? null;
        const resolution = product
          ? this.variants.resolve(product, line.attributes)
          : null;
        const item = line.variantRowId
          ? toVariantCartItemDto(line, variantById.get(line.variantRowId))
          : toCartItemDto(line, product, resolution);
        return {
          lineId: line.id,
          productId: line.productId,
          ...(line.variantRowId ? { variantId: item.VariantId } : {}),
          productName: item.ProductName,
          sku: item.Sku,
          attributeInfo: item.AttributeInfo,
          quantity: line.quantity,
          unitPrice: item.UnitPrice,
          subTotal: item.SubTotal,
          warnings: item.Warnings,
          createdAt: line.createdAt,
          updatedAt: line.updatedAt,
        };
      });
      const owner =
        list.customerId === null
          ? {
              ownerType: 'guest' as const,
              customerId: null,
              customerEmail: null,
              customerName: null,
              deviceIdHint: deviceIdHint(list.deviceId),
            }
          : {
              ...customerFields(
                list.customerId,
                contactById.get(list.customerId),
              ),
              deviceIdHint: null,
            };
      return {
        ...owner,
        lineCount: list.lineCount,
        totalQuantity: list.totalQuantity,
        subTotal: roundMoney(
          lines.reduce((sum, line) => sum + (line.subTotal ?? 0), 0),
        ),
        updatedAt: list.updatedAt,
        lines,
      };
    });
  }
}

function customerFields(
  customerId: number,
  contact:
    Pick<CustomerContact, 'email' | 'firstName' | 'lastName'> | undefined,
) {
  const name = [contact?.firstName, contact?.lastName]
    .filter(Boolean)
    .join(' ');
  return {
    ownerType: 'customer' as const,
    customerId,
    customerEmail: contact?.email ?? null,
    customerName: name || null,
  };
}
