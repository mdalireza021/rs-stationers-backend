import { Injectable } from '@nestjs/common';
import { totalPages } from '../../common/paging.js';
import { isDuplicateKeyOn } from '../../database/duplicate-key.js';
import {
  type Transaction,
  TransactionRunner,
} from '../../database/transaction-runner.js';
import {
  CouponAdminRepository,
  type CouponTargets,
  type NewCouponRow,
} from './coupon-admin.repository.js';
import { type CouponDraft, couponProblems } from './coupon-rules.js';
import { CouponErrorCode, CouponException } from './coupon.errors.js';
import type {
  CouponDetailsDto,
  CouponListQueryDto,
  CouponPageDto,
  CouponStatisticsDto,
  CouponStatusDto,
  CouponSummaryDto,
  CreateCouponDto,
  RedemptionListQueryDto,
  RedemptionPageDto,
  UpdateCouponDto,
} from './dto/admin-coupon.dto.js';

type Stored = NonNullable<
  Awaited<ReturnType<CouponAdminRepository['findById']>>
>;

const toSummary = (coupon: Stored): CouponSummaryDto => ({
  id: coupon.id,
  code: coupon.code,
  name: coupon.name,
  discountType: coupon.discountType,
  discountValue: coupon.discountValue,
  currency: coupon.currency,
  minimumOrderAmount: coupon.minimumOrderAmount,
  maximumDiscountAmount: coupon.maximumDiscountAmount,
  startsAt: coupon.startsAt,
  expiresAt: coupon.expiresAt,
  totalUsageLimit: coupon.totalUsageLimit,
  perCustomerUsageLimit: coupon.perCustomerUsageLimit,
  firstOrderOnly: coupon.firstOrderOnly,
  applicabilityScope: coupon.applicabilityScope,
  status: coupon.status,
  isStackable: coupon.isStackable,
  isPublic: coupon.isPublic,
  usageCount: coupon.usageCount,
  createdAt: coupon.createdAt,
  updatedAt: coupon.updatedAt,
});

const invalid = (problems: string[]) =>
  new CouponException(CouponErrorCode.Invalid, problems);

const notFound = (id: string) =>
  new CouponException(CouponErrorCode.NotFound, `There is no coupon ${id}`);

const archived = () =>
  new CouponException(
    CouponErrorCode.Archived,
    'An archived coupon cannot be changed',
  );

const expired = () =>
  new CouponException(
    CouponErrorCode.Expired,
    'Move its end date before activating it',
  );

/**
 * Managing coupons. Every change, to a list too, moves `updatedAt`, which
 * checkout relies on to refuse a coupon edited while an order is placed.
 */
@Injectable()
export class CouponAdminService {
  constructor(
    private readonly coupons: CouponAdminRepository,
    private readonly transactions: TransactionRunner,
  ) {}

  async list(
    query: CouponListQueryDto,
    now: Date = new Date(),
  ): Promise<CouponPageDto> {
    const { items, totalCount } = await this.coupons.findPage(query, now);
    const { pageNumber, pageSize } = query;
    return {
      items: items.map(toSummary),
      pageNumber,
      pageSize,
      totalCount,
      totalPages: totalPages(totalCount, pageSize),
    };
  }

  async get(id: string): Promise<CouponDetailsDto> {
    const coupon = await this.require(id);
    const { products, categories, customers } = await this.coupons.targets(id);
    const named = ({ id, name }: { id: number; name: string }) => ({
      id,
      name,
    });
    return {
      ...toSummary(coupon),
      description: coupon.description,
      products: products.map(named),
      categories: categories.map(named),
      customerEligibility:
        customers.length > 0 ? 'SPECIFIC_CUSTOMERS' : 'ALL_CUSTOMERS',
      customers: customers.map(({ id, name, email }) => ({
        id,
        name,
        email: email ?? null,
      })),
      createdBy: coupon.createdBy,
      updatedBy: coupon.updatedBy,
      archivedAt: coupon.deletedAt,
    };
  }

  async redemptions(
    id: string,
    query: RedemptionListQueryDto,
  ): Promise<RedemptionPageDto> {
    await this.require(id);
    const { items, totalCount } = await this.coupons.redemptions(id, query);
    const { pageNumber, pageSize } = query;
    return {
      items: items.map(
        ({ redemption: r, customer, lines, orderNumber, orderTotal }) => ({
          id: r.id,
          orderId: r.orderId,
          orderNumber,
          orderTotal,
          customer,
          status: r.status,
          couponCode: r.couponCodeSnapshot,
          discountType: r.discountTypeSnapshot,
          discountAmount: r.discountAmount,
          shippingDiscountAmount: r.shippingDiscountAmount,
          currency: r.currency,
          reservedAt: r.reservedAt,
          redeemedAt: r.redeemedAt,
          expiresAt: r.expiresAt,
          lines,
        }),
      ),
      pageNumber,
      pageSize,
      totalCount,
      totalPages: totalPages(totalCount, pageSize),
    };
  }

  async statistics(id: string): Promise<CouponStatisticsDto> {
    const { totalUsageLimit } = await this.require(id);
    const statistics = await this.coupons.statistics(id);
    return {
      ...statistics,
      totalUsageLimit,
      remainingUses:
        totalUsageLimit === null
          ? null
          : Math.max(0, totalUsageLimit - statistics.usageCount),
    };
  }

  private async require(id: string): Promise<Stored> {
    const coupon = await this.coupons.findById(id);
    if (!coupon) throw notFound(id);
    return coupon;
  }

  async create(
    form: CreateCouponDto,
    adminId: number,
    now: Date = new Date(),
  ): Promise<CouponDetailsDto> {
    const draft: CouponDraft = {
      code: form.code,
      name: form.name,
      description: form.description || null,
      discountType: form.discountType,
      discountValue: form.discountValue ?? '0',
      minimumOrderAmount: form.minimumOrderAmount ?? '0',
      maximumDiscountAmount: form.maximumDiscountAmount ?? null,
      startsAt: form.startsAt ?? null,
      expiresAt: form.expiresAt ?? null,
      totalUsageLimit: form.totalUsageLimit ?? null,
      perCustomerUsageLimit: form.perCustomerUsageLimit ?? null,
      firstOrderOnly: form.firstOrderOnly ?? false,
      applicabilityScope: form.applicabilityScope ?? 'ALL_PRODUCTS',
      productIds: form.productIds ?? [],
      categoryIds: form.categoryIds ?? [],
      customerEligibility: form.customerEligibility ?? 'ALL_CUSTOMERS',
      customerIds: form.customerIds ?? [],
      status: form.status ?? 'DRAFT',
      isPublic: form.isPublic ?? false,
    };
    this.assertValid(draft);
    if (
      draft.status === 'ACTIVE' &&
      draft.expiresAt &&
      draft.expiresAt <= now
    ) {
      throw expired();
    }

    const id = await this.saving(draft.code, async (tx) => {
      const lists = await this.resolveLists(draft, tx);
      const id = await this.coupons.insert(
        { ...this.rowOf(draft), createdBy: adminId, updatedBy: adminId },
        tx,
      );
      await this.coupons.replaceTargets(id, lists, tx);
      return id;
    });
    return this.get(id);
  }

  async update(
    id: string,
    form: UpdateCouponDto,
    adminId: number,
  ): Promise<CouponDetailsDto> {
    await this.saving(form.code ?? '', async (tx) => {
      const coupon = await this.coupons.lock(id, tx);
      if (!coupon) throw notFound(id);
      if (coupon.status === 'ARCHIVED') throw archived();
      const current = await this.coupons.targets(id, tx);
      const draft = this.merge(coupon, current, form);
      this.assertValid(draft);

      const locked = [
        draft.code.toUpperCase() !== coupon.normalizedCode && 'code',
        draft.discountType !== coupon.discountType && 'discountType',
      ].filter((field): field is string => Boolean(field));
      if (locked.length > 0 && (await this.coupons.hasRedemption(id, tx))) {
        throw new CouponException(
          CouponErrorCode.FieldLocked,
          locked.map((field) => `${field} cannot change once used`),
        );
      }

      const lists = await this.resolveLists(draft, tx, current);
      await this.coupons.update(
        id,
        {
          ...this.rowOf(draft),
          updatedBy: adminId,
          updatedAt: new Date(),
        },
        tx,
      );
      await this.coupons.replaceTargets(id, lists, tx);
    });
    return this.get(id);
  }

  /** Switches a coupon on or off. */
  async setStatus(
    id: string,
    { status }: CouponStatusDto,
    adminId: number,
    now: Date = new Date(),
  ): Promise<CouponDetailsDto> {
    await this.transactions.run(async (tx) => {
      const coupon = await this.coupons.lock(id, tx);
      if (!coupon) throw notFound(id);
      if (coupon.status === 'ARCHIVED') throw archived();
      if (status === 'ACTIVE' && coupon.expiresAt && coupon.expiresAt <= now) {
        throw expired();
      }
      if (coupon.status === status) return;
      await this.coupons.update(
        id,
        { status, updatedBy: adminId, updatedAt: new Date() },
        tx,
      );
    });
    return this.get(id);
  }

  /**
   * Retires the coupon for good. Nothing is erased: its uses and the orders
   * that hold it stay. Archiving again changes nothing.
   */
  async archive(id: string, adminId: number): Promise<CouponDetailsDto> {
    await this.transactions.run(async (tx) => {
      const coupon = await this.coupons.lock(id, tx);
      if (!coupon) throw notFound(id);
      if (coupon.status === 'ARCHIVED') return;
      const now = new Date();
      await this.coupons.update(
        id,
        {
          status: 'ARCHIVED',
          deletedAt: now,
          updatedBy: adminId,
          updatedAt: now,
        },
        tx,
      );
    });
    return this.get(id);
  }

  private assertValid(draft: CouponDraft): void {
    const problems = couponProblems(draft);
    if (problems.length > 0) throw invalid(problems);
  }

  /** The coupon as it would be with the form's changes. */
  private merge(
    coupon: NonNullable<Awaited<ReturnType<CouponAdminRepository['lock']>>>,
    current: CouponTargets,
    form: UpdateCouponDto,
  ): CouponDraft {
    const given = <T>(value: T | undefined, stored: T): T =>
      value === undefined ? stored : value;
    const scope = form.applicabilityScope ?? coupon.applicabilityScope;
    const eligibility =
      form.customerEligibility ??
      (current.customers.length > 0 ? 'SPECIFIC_CUSTOMERS' : 'ALL_CUSTOMERS');
    // A list not sent is dropped when the new scope has no use for it.
    const kept = (
      sent: number[] | undefined,
      stored: CouponTargets['products'],
      used: boolean,
    ) => sent ?? (used ? stored.map((target) => target.id) : []);
    const type = form.discountType ?? coupon.discountType;
    return {
      code: form.code ?? coupon.code,
      name: form.name ?? coupon.name,
      description: given(form.description, coupon.description) || null,
      discountType: type,
      discountValue:
        form.discountValue ??
        (type === 'FREE_SHIPPING' ? '0' : coupon.discountValue),
      minimumOrderAmount: form.minimumOrderAmount ?? coupon.minimumOrderAmount,
      maximumDiscountAmount: given(
        form.maximumDiscountAmount,
        coupon.maximumDiscountAmount,
      ),
      startsAt: given(form.startsAt, coupon.startsAt),
      expiresAt: given(form.expiresAt, coupon.expiresAt),
      totalUsageLimit: given(form.totalUsageLimit, coupon.totalUsageLimit),
      perCustomerUsageLimit: given(
        form.perCustomerUsageLimit,
        coupon.perCustomerUsageLimit,
      ),
      firstOrderOnly: form.firstOrderOnly ?? coupon.firstOrderOnly,
      applicabilityScope: scope,
      productIds: kept(
        form.productIds,
        current.products,
        scope === 'SPECIFIC_PRODUCTS',
      ),
      categoryIds: kept(
        form.categoryIds,
        current.categories,
        scope === 'SPECIFIC_CATEGORIES',
      ),
      customerEligibility: eligibility,
      customerIds: kept(
        form.customerIds,
        current.customers,
        eligibility === 'SPECIFIC_CUSTOMERS',
      ),
      status: coupon.status,
      isPublic: form.isPublic ?? coupon.isPublic,
    };
  }

  /**
   * The lists as row ids. An id already listed stays valid though its product,
   * category or customer was deleted since.
   * @throws CouponException COUPON_INVALID naming the ids that do not exist.
   */
  private async resolveLists(
    draft: CouponDraft,
    tx: Transaction,
    current?: CouponTargets,
  ) {
    const problems: string[] = [];
    const resolve = <T>(
      field: string,
      ids: number[],
      found: Map<number, T>,
      listed: CouponTargets['products'] = [],
    ): T[] => {
      const known = new Map(listed.map((t) => [t.id, t.rowId as T]));
      const missing = ids.filter((id) => !found.has(id) && !known.has(id));
      if (missing.length > 0) {
        problems.push(`${field}: there is no ${missing.join(', ')}`);
      }
      return ids.flatMap((id) => found.get(id) ?? known.get(id) ?? []);
    };
    const productIds = resolve(
      'productIds',
      draft.productIds,
      await this.coupons.productRowIds(draft.productIds, tx),
      current?.products,
    );
    const categoryIds = resolve(
      'categoryIds',
      draft.categoryIds,
      await this.coupons.categoryRowIds(draft.categoryIds, tx),
      current?.categories,
    );
    const customers = await this.coupons.customerIds(draft.customerIds, tx);
    const customerIds = resolve(
      'customerIds',
      draft.customerIds,
      new Map([...customers].map((id) => [id, id])),
      current?.customers,
    );
    if (problems.length > 0) throw invalid(problems);
    return { productIds, categoryIds, customerIds };
  }

  private rowOf(draft: CouponDraft): NewCouponRow {
    return {
      code: draft.code,
      normalizedCode: draft.code.toUpperCase(),
      name: draft.name,
      description: draft.description,
      discountType: draft.discountType,
      discountValue: draft.discountValue,
      minimumOrderAmount: draft.minimumOrderAmount,
      maximumDiscountAmount: draft.maximumDiscountAmount,
      startsAt: draft.startsAt,
      expiresAt: draft.expiresAt,
      totalUsageLimit: draft.totalUsageLimit,
      perCustomerUsageLimit: draft.perCustomerUsageLimit,
      firstOrderOnly: draft.firstOrderOnly,
      applicabilityScope: draft.applicabilityScope,
      status: draft.status,
      isPublic: draft.isPublic,
    };
  }

  /** Runs `work` in a transaction, answering a taken code as such. */
  private async saving<T>(
    code: string,
    work: (tx: Transaction) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.transactions.run(work);
    } catch (error) {
      if (isDuplicateKeyOn(error, 'coupons_normalized_code_uq')) {
        throw new CouponException(
          CouponErrorCode.CodeInUse,
          `${code.toUpperCase()} belongs to another coupon, possibly an archived one`,
        );
      }
      throw error;
    }
  }
}
