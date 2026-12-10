import { Test } from '@nestjs/testing';
import { ProductRepository } from '../catalog/product.repository.js';
import { ProductVariantResolver } from '../catalog/product-variant.resolver.js';
import { eraser } from '../../../test/fixtures/catalog.fixtures.js';
import { CustomerRepository } from '../customer/customer.repository.js';
import {
  AdminCartViewService,
  deviceIdHint,
} from './admin-cart-view.service.js';
import { ShoppingCartType } from './shopping-cart-type.js';
import {
  type CartOwnerList,
  ShoppingCartRepository,
} from './shopping-cart.repository.js';
import { noVariants } from '../../../test/fixtures/catalog-line.fixtures.js';

const at = new Date('2026-12-04T10:00:00Z');
const line = (productId: number, quantity: number) => ({
  id: productId,
  productId,
  attributes: [],
  attributesKey: '',
  quantity,
  createdAt: at,
  updatedAt: at,
});
const list = (change: Partial<CartOwnerList>): CartOwnerList => ({
  owner: 'customer:7',
  customerId: 7,
  deviceId: null,
  lineCount: 2,
  totalQuantity: 3,
  updatedAt: at,
  lines: [line(1003, 2), line(9999, 1)],
  ...change,
});

describe('deviceIdHint', () => {
  it('keeps only the ends of a device id', () => {
    expect(deviceIdHint('guest-device-123456')).toBe('gues…3456');
    expect(deviceIdHint('short')).toBe('…');
    expect(deviceIdHint(null)).toBeNull();
  });
});

describe('AdminCartViewService', () => {
  let service: AdminCartViewService;
  const cart = { findOwnerPage: vi.fn() };
  const products = { findPublishedByIds: vi.fn() };
  const variants = { resolve: vi.fn() };
  const customers = { findByCustomerId: vi.fn(), findContacts: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    products.findPublishedByIds.mockResolvedValue([eraser()]);
    variants.resolve.mockImplementation((product: ReturnType<typeof eraser>) =>
      new ProductVariantResolver().resolve(product, []),
    );
    customers.findContacts.mockResolvedValue([
      {
        customerId: 7,
        email: 'jane@example.com',
        firstName: 'Jane',
        lastName: null,
      },
    ]);
    const moduleRef = await Test.createTestingModule({
      providers: [
        ...noVariants,
        AdminCartViewService,
        { provide: ShoppingCartRepository, useValue: cart },
        { provide: ProductRepository, useValue: products },
        { provide: ProductVariantResolver, useValue: variants },
        { provide: CustomerRepository, useValue: customers },
      ],
    }).compile();
    service = moduleRef.get(AdminCartViewService);
  });

  it('prices each list now and names its owner', async () => {
    cart.findOwnerPage.mockResolvedValue({
      items: [
        list({}),
        list({
          owner: 'guest:guest-device-123456',
          customerId: null,
          deviceId: 'guest-device-123456',
          lines: [],
        }),
      ],
      totalCount: 21,
    });

    const page = await service.list({
      pageNumber: 2,
      pageSize: 10,
      shoppingCartType: ShoppingCartType.ShoppingCart,
      productId: 1003,
    });

    expect(cart.findOwnerPage).toHaveBeenCalledWith(
      {
        type: ShoppingCartType.ShoppingCart,
        ownerType: undefined,
        customerId: undefined,
        productId: 1003,
        updatedFrom: undefined,
        updatedTo: undefined,
      },
      { pageNumber: 2, pageSize: 10 },
    );
    expect(products.findPublishedByIds).toHaveBeenCalledWith([1003, 9999]);
    expect(page).toMatchObject({ totalCount: 21, totalPages: 3 });
    const [customer, guest] = page.items;
    expect(customer).toMatchObject({
      ownerType: 'customer',
      customerEmail: 'jane@example.com',
      customerName: 'Jane',
      deviceIdHint: null,
      // The product no longer sold counts 0.
      subTotal: 30,
    });
    expect(customer.lines.map((l) => [l.productName, l.unitPrice])).toEqual([
      ['Dust-Free Eraser', 15],
      [null, null],
    ]);
    expect(customer.lines[1].warnings).not.toEqual([]);
    expect(guest).toMatchObject({
      ownerType: 'guest',
      customerId: null,
      deviceIdHint: 'gues…3456',
      subTotal: 0,
    });
  });

  it("refuses a customer's id with guests' lists", async () => {
    await expect(
      service.list({
        pageNumber: 1,
        pageSize: 20,
        shoppingCartType: ShoppingCartType.ShoppingCart,
        customerId: 7,
        ownerType: 'guest',
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(cart.findOwnerPage).not.toHaveBeenCalled();
  });

  it("shows a customer's empty list, and 404 for no customer", async () => {
    customers.findByCustomerId.mockResolvedValue({
      customerId: 7,
      email: 'jane@example.com',
      firstName: 'Jane',
      lastName: 'Doe',
    });
    cart.findOwnerPage.mockResolvedValue({ items: [], totalCount: 0 });

    await expect(
      service.forCustomer(7, ShoppingCartType.Wishlist),
    ).resolves.toEqual({
      ownerType: 'customer',
      customerId: 7,
      customerEmail: 'jane@example.com',
      customerName: 'Jane Doe',
      deviceIdHint: null,
      lineCount: 0,
      totalQuantity: 0,
      subTotal: 0,
      updatedAt: null,
      lines: [],
    });
    expect(cart.findOwnerPage).toHaveBeenCalledWith(
      { type: ShoppingCartType.Wishlist, customerId: 7 },
      { pageNumber: 1, pageSize: 1 },
    );

    customers.findByCustomerId.mockResolvedValue(null);
    await expect(
      service.forCustomer(7, ShoppingCartType.ShoppingCart),
    ).rejects.toMatchObject({ status: 404 });
  });
});
