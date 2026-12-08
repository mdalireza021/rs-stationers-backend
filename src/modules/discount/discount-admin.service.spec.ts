import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  discountOf,
  welcomeCoupon,
} from '../../../test/fixtures/discount.fixtures.js';
import { CategoryRepository } from '../catalog/category.repository.js';
import { ManufacturerRepository } from '../catalog/manufacturer.repository.js';
import { ProductRepository } from '../catalog/product.repository.js';
import {
  DiscountAdminService,
  discountRuleErrors,
  toDiscountInput,
} from './discount-admin.service.js';
import { DiscountLimitation, DiscountType } from './discount-type.js';
import { DiscountUsageRepository } from './discount-usage.repository.js';
import {
  DiscountRepository,
  DuplicateCouponCodeError,
} from './discount.repository.js';
import type { DiscountFormDto } from './dto/admin-discount.dto.js';

const welcomeForm = (
  change: Partial<DiscountFormDto> = {},
): DiscountFormDto => ({
  name: 'Welcome tk 100 off',
  discountType: DiscountType.AssignedToOrderSubTotal,
  discountAmount: 100,
  requiresCouponCode: true,
  couponCode: ' welcome100 ',
  discountLimitation: DiscountLimitation.NTimesPerCustomer,
  minimumSubTotal: 1000,
  ...change,
});

const errorsOf = async (promise: Promise<unknown>): Promise<unknown> => {
  const error: unknown = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(BadRequestException);
  return (error as BadRequestException).getResponse();
};

describe('discount admin rules', () => {
  it('fills in the defaults and stores the coupon code in upper case', () => {
    expect(
      toDiscountInput({
        name: 'Notebooks',
        discountType: DiscountType.AssignedToCategories,
        usePercentage: true,
        discountPercentage: 10,
        categoryIds: [4, 4, 3],
        couponCode: 'books-10',
      }),
    ).toEqual({
      name: 'Notebooks',
      discountType: DiscountType.AssignedToCategories,
      usePercentage: true,
      discountPercentage: 10,
      discountAmount: 0,
      maximumDiscountAmount: null,
      startDate: null,
      endDate: null,
      requiresCouponCode: false,
      couponCode: 'BOOKS-10',
      discountLimitation: DiscountLimitation.Unlimited,
      limitationTimes: 1,
      isCumulative: false,
      productIds: [],
      categoryIds: [4, 3],
      manufacturerIds: [],
      minimumSubTotal: null,
      customerRoles: [],
      active: true,
    });
  });

  it('accepts a consistent discount', () => {
    expect(discountRuleErrors(toDiscountInput(welcomeForm()))).toEqual([]);
    expect(
      discountRuleErrors(
        toDiscountInput({
          name: 'Half price delivery, at most tk 50',
          discountType: DiscountType.AssignedToShipping,
          usePercentage: true,
          discountPercentage: 50,
          maximumDiscountAmount: 50,
          customerRoles: ['Registered'],
        }),
      ),
    ).toEqual([]);
  });

  it('lists every rule a discount breaks', () => {
    expect(
      discountRuleErrors(
        toDiscountInput({
          name: 'Broken',
          discountType: DiscountType.AssignedToSkus,
          discountAmount: 0,
          maximumDiscountAmount: 20,
          startDate: new Date('2026-12-31T00:00:00Z'),
          endDate: new Date('2026-12-01T00:00:00Z'),
          requiresCouponCode: true,
          categoryIds: [3],
          minimumSubTotal: 500,
          customerRoles: ['Vendors'],
        }),
      ),
    ).toEqual([
      'discountAmount must be more than 0 without usePercentage',
      'maximumDiscountAmount applies only with usePercentage',
      'startDate must not be after endDate',
      'couponCode is required when requiresCouponCode is true',
      'productIds must not be empty for AssignedToSkus discounts',
      'categoryIds applies only to AssignedToCategories discounts',
      'minimumSubTotal does not apply to product discounts',
      'customerRoles: Vendors is not a role; use Administrators or Registered',
    ]);
    expect(
      discountRuleErrors(
        toDiscountInput({
          name: 'Zero percent',
          discountType: DiscountType.AssignedToOrderTotal,
          usePercentage: true,
          couponCode: 'FREE',
        }),
      ),
    ).toEqual([
      'discountPercentage must be more than 0 with usePercentage',
      'couponCode needs requiresCouponCode to be true',
    ]);
  });
});

describe('DiscountAdminService', () => {
  let service: DiscountAdminService;
  const discounts = {
    findPage: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const usages = { countByDiscount: vi.fn(), findPage: vi.fn() };
  const products = { existingIds: vi.fn() };
  const categories = { findAll: vi.fn() };
  const manufacturers = { findAll: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    discounts.findById.mockResolvedValue(welcomeCoupon());
    discounts.create.mockImplementation((input: object) =>
      Promise.resolve({ ...input, discountId: 2, usageCount: 0 }),
    );
    discounts.update.mockImplementation((discountId: number, input: object) =>
      Promise.resolve({ ...input, discountId, usageCount: 3 }),
    );
    usages.countByDiscount.mockResolvedValue(new Map([[2, 3]]));
    products.existingIds.mockResolvedValue(new Set([1001]));
    categories.findAll.mockResolvedValue([
      { categoryId: 3 },
      { categoryId: 4 },
    ]);
    manufacturers.findAll.mockResolvedValue([{ manufacturerId: 5 }]);

    const moduleRef = await Test.createTestingModule({
      providers: [
        DiscountAdminService,
        { provide: DiscountRepository, useValue: discounts },
        { provide: DiscountUsageRepository, useValue: usages },
        { provide: ProductRepository, useValue: products },
        { provide: CategoryRepository, useValue: categories },
        { provide: ManufacturerRepository, useValue: manufacturers },
      ],
    }).compile();
    service = moduleRef.get(DiscountAdminService);
  });

  it('lists a page of discounts with how often each was used', async () => {
    discounts.findPage.mockResolvedValue({
      items: [welcomeCoupon(), discountOf()],
      totalCount: 2,
    });

    const page = await service.list({
      pageNumber: 1,
      pageSize: 20,
      active: 'true',
      q: '',
    });
    expect(discounts.findPage).toHaveBeenCalledWith(
      { discountType: undefined, active: true, q: undefined },
      { pageNumber: 1, pageSize: 20 },
    );
    expect(usages.countByDiscount).toHaveBeenCalledWith([2, 1]);
    expect(page).toMatchObject({
      items: [
        { discountId: 2, couponCode: 'WELCOME100', timesUsed: 3 },
        { discountId: 1, timesUsed: 0 },
      ],
      totalCount: 2,
      totalPages: 1,
    });
  });

  it('gets one discount, or 404', async () => {
    await expect(service.get(2)).resolves.toMatchObject({
      discountId: 2,
      name: 'Welcome tk 100 off',
      timesUsed: 3,
    });

    discounts.findById.mockResolvedValue(null);
    await expect(service.get(9)).rejects.toBeInstanceOf(NotFoundException);
  });

  describe('create', () => {
    it('saves a valid discount', async () => {
      await expect(service.create(welcomeForm())).resolves.toMatchObject({
        discountId: 2,
        couponCode: 'WELCOME100',
        minimumSubTotal: 1000,
        timesUsed: 0,
      });
      expect(discounts.create).toHaveBeenCalledWith(
        expect.objectContaining({
          couponCode: 'WELCOME100',
          discountLimitation: DiscountLimitation.NTimesPerCustomer,
        }),
      );
      // A subtotal discount has no targets to look up.
      expect(products.existingIds).toHaveBeenCalledWith([]);
      expect(categories.findAll).not.toHaveBeenCalled();
    });

    it('refuses targets that do not exist, with the rules it breaks', async () => {
      expect(
        await errorsOf(
          service.create({
            name: 'Ghosts',
            discountType: DiscountType.AssignedToSkus,
            discountAmount: 10,
            productIds: [1001, 404],
            categoryIds: [9],
            manufacturerIds: [8],
          }),
        ),
      ).toEqual({
        message: 'The discount is not valid',
        errors: [
          'categoryIds applies only to AssignedToCategories discounts',
          'manufacturerIds applies only to AssignedToManufacturers discounts',
          'Product 404 does not exist',
          'Category 9 does not exist',
          'Manufacturer 8 does not exist',
        ],
      });
      expect(discounts.create).not.toHaveBeenCalled();
    });

    it('refuses a coupon code another discount has', async () => {
      discounts.create.mockRejectedValue(
        new DuplicateCouponCodeError('WELCOME100'),
      );

      const error: unknown = await service
        .create(welcomeForm())
        .catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(ConflictException);
      expect((error as ConflictException).getResponse()).toEqual({
        message: 'The coupon code is taken',
        errors: ['Another discount has the coupon code WELCOME100'],
      });
    });
  });

  describe('update', () => {
    it('replaces the discount, keeping its usage', async () => {
      await expect(
        service.update(2, welcomeForm({ active: false })),
      ).resolves.toMatchObject({ discountId: 2, active: false, timesUsed: 3 });
      expect(discounts.update).toHaveBeenCalledWith(
        2,
        expect.objectContaining({ active: false }),
      );
    });

    it('leaves out targets deleted since they were saved, but refuses new ones', async () => {
      discounts.findById.mockResolvedValue(
        discountOf({
          discountId: 4,
          discountType: DiscountType.AssignedToCategories,
          categoryIds: [3, 9],
        }),
      );
      const form = {
        name: 'Notebooks',
        discountType: DiscountType.AssignedToCategories,
        discountAmount: 10,
      };

      await service.update(4, { ...form, categoryIds: [3, 9] });
      expect(discounts.update).toHaveBeenCalledWith(
        4,
        expect.objectContaining({ categoryIds: [3] }),
      );

      expect(
        await errorsOf(service.update(4, { ...form, categoryIds: [3, 9, 7] })),
      ).toEqual({
        message: 'The discount is not valid',
        errors: ['Category 7 does not exist'],
      });

      // With only deleted ones left, the discount needs a category again.
      expect(
        await errorsOf(service.update(4, { ...form, categoryIds: [9] })),
      ).toEqual({
        message: 'The discount is not valid',
        errors: [
          'categoryIds must not be empty for AssignedToCategories discounts',
        ],
      });
    });

    it('returns 404 for a missing discount, before checking the form', async () => {
      discounts.findById.mockResolvedValue(null);

      await expect(
        service.update(9, welcomeForm({ discountAmount: 0 })),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(discounts.update).not.toHaveBeenCalled();
    });

    it('returns 404 when the discount was deleted meanwhile', async () => {
      discounts.update.mockResolvedValue(null);

      await expect(service.update(2, welcomeForm())).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  it('deletes a discount, or returns 404', async () => {
    discounts.delete.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    await expect(service.delete(2)).resolves.toBeUndefined();
    await expect(service.delete(9)).rejects.toBeInstanceOf(NotFoundException);
  });

  it("lists a discount's usage, newest first", async () => {
    const createdAt = new Date('2026-12-04T12:00:00Z');
    usages.findPage.mockResolvedValue({
      items: [
        {
          discountId: 2,
          orderId: 7,
          customOrderNumber: 'RS-000007',
          customerId: 5,
          amount: 100,
          createdAt,
        },
      ],
      totalCount: 21,
    });

    await expect(
      service.usage(2, { pageNumber: 2, pageSize: 20 }),
    ).resolves.toEqual({
      items: [
        {
          orderId: 7,
          customOrderNumber: 'RS-000007',
          customerId: 5,
          amount: 100,
          createdAt,
        },
      ],
      pageNumber: 2,
      pageSize: 20,
      totalCount: 21,
      totalPages: 2,
    });
    expect(usages.findPage).toHaveBeenCalledWith(2, {
      pageNumber: 2,
      pageSize: 20,
    });

    discounts.findById.mockResolvedValue(null);
    await expect(
      service.usage(9, { pageNumber: 1, pageSize: 20 }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
