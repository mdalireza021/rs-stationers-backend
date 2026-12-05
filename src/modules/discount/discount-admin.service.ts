import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { totalPages } from '../../common/paging.js';
import { CategoryRepository } from '../catalog/category.repository.js';
import { ManufacturerRepository } from '../catalog/manufacturer.repository.js';
import { ProductRepository } from '../catalog/product.repository.js';
import { CustomerRole } from '../security/permissions.js';
import { normalizeCouponCode } from './coupon-code.js';
import {
  DiscountLimitation,
  DiscountType,
  isProductDiscountType,
} from './discount-type.js';
import { DiscountUsageRepository } from './discount-usage.repository.js';
import {
  type DiscountInput,
  DiscountRepository,
  DuplicateCouponCodeError,
} from './discount.repository.js';
import type {
  AdminDiscountDto,
  AdminDiscountListQueryDto,
  AdminDiscountPageDto,
  AdminDiscountUsagePageDto,
  AdminPageQueryDto,
  DiscountFormDto,
} from './dto/admin-discount.dto.js';
import type { Discount } from './schemas/discount.schema.js';

export const DISCOUNT_NOT_VALID_MESSAGE = 'The discount is not valid';
export const COUPON_CODE_TAKEN_MESSAGE = 'The coupon code is taken';

/** The target list each product discount type uses. */
const TARGET_LISTS = [
  ['productIds', DiscountType.AssignedToSkus],
  ['categoryIds', DiscountType.AssignedToCategories],
  ['manufacturerIds', DiscountType.AssignedToManufacturers],
] as const;

const KNOWN_ROLES: readonly string[] = Object.values(CustomerRole);

const unique = (ids: readonly number[] | undefined): number[] => [
  ...new Set(ids ?? []),
];

const notFound = (discountId: number): NotFoundException =>
  new NotFoundException({
    message: 'Discount not found',
    errors: [`There is no discount with id ${discountId}`],
  });

/** The discount a form describes, with the defaults for what it leaves out. */
export function toDiscountInput(form: DiscountFormDto): DiscountInput {
  const couponCode = form.couponCode
    ? normalizeCouponCode(form.couponCode)
    : null;
  return {
    name: form.name,
    discountType: form.discountType,
    usePercentage: form.usePercentage ?? false,
    discountPercentage: form.discountPercentage ?? 0,
    discountAmount: form.discountAmount ?? 0,
    maximumDiscountAmount: form.maximumDiscountAmount ?? null,
    startDate: form.startDate ?? null,
    endDate: form.endDate ?? null,
    requiresCouponCode: form.requiresCouponCode ?? false,
    couponCode,
    discountLimitation: form.discountLimitation ?? DiscountLimitation.Unlimited,
    limitationTimes: form.limitationTimes ?? 1,
    isCumulative: form.isCumulative ?? false,
    productIds: unique(form.productIds),
    categoryIds: unique(form.categoryIds),
    manufacturerIds: unique(form.manufacturerIds),
    minimumSubTotal: form.minimumSubTotal ?? null,
    customerRoles: [...new Set(form.customerRoles ?? [])],
    active: form.active ?? true,
  };
}

/**
 * Every rule between a discount's fields that the form's own validation
 * cannot check, as messages; empty when it is consistent.
 */
export function discountRuleErrors(input: DiscountInput): string[] {
  const errors: string[] = [];
  if (input.usePercentage) {
    if (input.discountPercentage <= 0) {
      errors.push('discountPercentage must be more than 0 with usePercentage');
    }
  } else {
    if (input.discountAmount <= 0) {
      errors.push('discountAmount must be more than 0 without usePercentage');
    }
    if (input.maximumDiscountAmount !== null) {
      errors.push('maximumDiscountAmount applies only with usePercentage');
    }
  }
  if (input.startDate && input.endDate && input.startDate > input.endDate) {
    errors.push('startDate must not be after endDate');
  }
  if (input.requiresCouponCode && input.couponCode === null) {
    errors.push('couponCode is required when requiresCouponCode is true');
  }
  if (!input.requiresCouponCode && input.couponCode !== null) {
    errors.push('couponCode needs requiresCouponCode to be true');
  }
  for (const [list, type] of TARGET_LISTS) {
    if (input.discountType === type && input[list].length === 0) {
      errors.push(`${list} must not be empty for ${type} discounts`);
    }
    if (input.discountType !== type && input[list].length > 0) {
      errors.push(`${list} applies only to ${type} discounts`);
    }
  }
  if (
    isProductDiscountType(input.discountType) &&
    input.minimumSubTotal !== null
  ) {
    errors.push('minimumSubTotal does not apply to product discounts');
  }
  for (const role of input.customerRoles) {
    if (!KNOWN_ROLES.includes(role)) {
      errors.push(
        `customerRoles: ${role} is not a role; use ${KNOWN_ROLES.join(' or ')}`,
      );
    }
  }
  return errors;
}

export const toAdminDiscountDto = (
  discount: Discount,
  timesUsed: number,
): AdminDiscountDto => ({
  discountId: discount.discountId,
  name: discount.name,
  discountType: discount.discountType,
  usePercentage: discount.usePercentage,
  discountPercentage: discount.discountPercentage,
  discountAmount: discount.discountAmount,
  maximumDiscountAmount: discount.maximumDiscountAmount,
  startDate: discount.startDate,
  endDate: discount.endDate,
  requiresCouponCode: discount.requiresCouponCode,
  couponCode: discount.couponCode,
  discountLimitation: discount.discountLimitation,
  limitationTimes: discount.limitationTimes,
  timesUsed,
  isCumulative: discount.isCumulative,
  productIds: [...discount.productIds],
  categoryIds: [...discount.categoryIds],
  manufacturerIds: [...discount.manufacturerIds],
  minimumSubTotal: discount.minimumSubTotal,
  customerRoles: [...discount.customerRoles],
  active: discount.active,
  createdAt: discount.createdAt ?? null,
  updatedAt: discount.updatedAt ?? null,
});

/** Discounts and their usage, for administrators. */
@Injectable()
export class DiscountAdminService {
  constructor(
    private readonly discounts: DiscountRepository,
    private readonly usages: DiscountUsageRepository,
    private readonly products: ProductRepository,
    private readonly categories: CategoryRepository,
    private readonly manufacturers: ManufacturerRepository,
  ) {}

  /** A page of discounts, newest first, with how often each was used. */
  async list(query: AdminDiscountListQueryDto): Promise<AdminDiscountPageDto> {
    const page = await this.discounts.findPage(
      {
        discountType: query.discountType,
        active:
          query.active === undefined ? undefined : query.active === 'true',
        q: query.q || undefined,
      },
      { pageNumber: query.pageNumber, pageSize: query.pageSize },
    );
    const timesUsed = await this.usages.countByDiscount(
      page.items.map((discount) => discount.discountId),
    );
    return {
      items: page.items.map((discount) =>
        toAdminDiscountDto(discount, timesUsed.get(discount.discountId) ?? 0),
      ),
      pageNumber: query.pageNumber,
      pageSize: query.pageSize,
      totalCount: page.totalCount,
      totalPages: totalPages(page.totalCount, query.pageSize),
    };
  }

  /** @throws NotFoundException when there is no such discount. */
  async get(discountId: number): Promise<AdminDiscountDto> {
    const discount = await this.discounts.findById(discountId);
    if (!discount) throw notFound(discountId);
    return this.withUsage(discount);
  }

  /**
   * @throws BadRequestException listing every rule the form breaks.
   * @throws ConflictException when another discount has the coupon code.
   */
  async create(form: DiscountFormDto): Promise<AdminDiscountDto> {
    const input = await this.validInput(form);
    const discount = await this.withConflictHandling(() =>
      this.discounts.create(input),
    );
    return toAdminDiscountDto(discount, 0);
  }

  /**
   * Replaces the discount; anything left out takes its default. Its usage
   * count and history stay.
   * @throws NotFoundException when there is no such discount.
   * @throws BadRequestException and ConflictException as `create`.
   */
  async update(
    discountId: number,
    form: DiscountFormDto,
  ): Promise<AdminDiscountDto> {
    const stored = await this.discounts.findById(discountId);
    if (!stored) throw notFound(discountId);
    const input = await this.validInput(form, stored);
    const discount = await this.withConflictHandling(() =>
      this.discounts.update(discountId, input),
    );
    // Deleted by another request since it was read.
    if (!discount) throw notFound(discountId);
    return this.withUsage(discount);
  }

  /**
   * Deletes the discount. Orders keep its name and amount, and its usage
   * history stays; carts with its coupon code show that the code no longer
   * exists. To stop it for a while, deactivate it instead.
   * @throws NotFoundException when there is no such discount.
   */
  async delete(discountId: number): Promise<void> {
    if (!(await this.discounts.delete(discountId))) {
      throw notFound(discountId);
    }
  }

  /**
   * The orders that used the discount, newest first.
   * @throws NotFoundException when there is no such discount.
   */
  async usage(
    discountId: number,
    query: AdminPageQueryDto,
  ): Promise<AdminDiscountUsagePageDto> {
    if (!(await this.discounts.findById(discountId))) {
      throw notFound(discountId);
    }
    const page = await this.usages.findPage(discountId, {
      pageNumber: query.pageNumber,
      pageSize: query.pageSize,
    });
    return {
      items: page.items.map((usage) => ({
        orderId: usage.orderId,
        customOrderNumber: usage.customOrderNumber,
        customerId: usage.customerId,
        amount: usage.amount,
        createdAt: usage.createdAt,
      })),
      pageNumber: query.pageNumber,
      pageSize: query.pageSize,
      totalCount: page.totalCount,
      totalPages: totalPages(page.totalCount, query.pageSize),
    };
  }

  private async withUsage(discount: Discount): Promise<AdminDiscountDto> {
    const timesUsed = await this.usages.countByDiscount([discount.discountId]);
    return toAdminDiscountDto(
      discount,
      timesUsed.get(discount.discountId) ?? 0,
    );
  }

  /**
   * The discount to save, or a 400 listing every problem. A product, category
   * or brand that no longer exists is refused when added, and left out when
   * `stored` already had it, so deleting one never blocks saving.
   */
  private async validInput(
    form: DiscountFormDto,
    stored: Discount | null = null,
  ): Promise<DiscountInput> {
    const input = toDiscountInput(form);

    const [products, categories, manufacturers] = await Promise.all([
      this.products.existingIds(input.productIds),
      input.categoryIds.length > 0
        ? this.categories
            .findAll()
            .then((all) => new Set(all.map((category) => category.categoryId)))
        : new Set<number>(),
      input.manufacturerIds.length > 0
        ? this.manufacturers
            .findAll()
            .then(
              (all) =>
                new Set(all.map((manufacturer) => manufacturer.manufacturerId)),
            )
        : new Set<number>(),
    ]);
    const errors: string[] = [];
    const existing = (
      field: 'productIds' | 'categoryIds' | 'manufacturerIds',
      found: ReadonlySet<number>,
      name: string,
    ): number[] =>
      input[field].filter((id) => {
        if (found.has(id)) return true;
        // Deleted since it was saved: left out.
        if (stored?.[field].includes(id)) return false;
        errors.push(`${name} ${id} does not exist`);
        return true;
      });
    input.productIds = existing('productIds', products, 'Product');
    input.categoryIds = existing('categoryIds', categories, 'Category');
    input.manufacturerIds = existing(
      'manufacturerIds',
      manufacturers,
      'Manufacturer',
    );
    // The rules see the discount without what was left out.
    errors.unshift(...discountRuleErrors(input));

    if (errors.length > 0) {
      throw new BadRequestException({
        message: DISCOUNT_NOT_VALID_MESSAGE,
        errors,
      });
    }
    return input;
  }

  private async withConflictHandling<T>(action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      if (error instanceof DuplicateCouponCodeError) {
        throw new ConflictException({
          message: COUPON_CODE_TAKEN_MESSAGE,
          errors: [`Another discount has the coupon code ${error.couponCode}`],
        });
      }
      throw error;
    }
  }
}
