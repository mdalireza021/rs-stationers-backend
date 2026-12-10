import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from '../../src/database/schema/index.js';

/**
 * The integrity rules of the `catalog` schema (migrations 0005 to 0014),
 * which only a real PostgreSQL enforces: constraints, deferred triggers and
 * racing transactions.
 */
describe('catalog schema', () => {
  let pool: pg.Pool;
  let counter = 0;

  beforeAll(() => {
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4 });
  });

  afterAll(async () => {
    await pool.end();
  });

  const next = () => ++counter;

  async function transaction<T>(
    work: (client: pg.PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query('begin');
      const result = await work(client);
      await client.query('commit');
      return result;
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }

  async function insert(
    db: pg.Pool | pg.PoolClient,
    table: string,
    row: Record<string, unknown>,
  ): Promise<void> {
    const columns = Object.keys(row);
    await db.query(
      `insert into catalog.${table} (${columns.join(', ')})
       values (${columns.map((_, i) => `$${i + 1}`).join(', ')})`,
      Object.values(row),
    );
  }

  /** A `select` attribute with the given options. */
  async function attribute(...values: string[]) {
    const id = randomUUID();
    const n = next();
    await insert(pool, 'attribute_definitions', {
      id,
      code: n,
      key: `attribute_${n}`,
      name: 'Colour',
      input_type: 'SELECT',
      scope: 'VARIANT_OPTION',
    });
    const options: string[] = [];
    for (const value of values) {
      const optionId = randomUUID();
      await insert(pool, 'attribute_options', {
        id: optionId,
        code: next(),
        attribute_id: id,
        value,
      });
      options.push(optionId);
    }
    return { id, options };
  }

  async function product(status = 'DRAFT', axis?: string): Promise<string> {
    const id = randomUUID();
    const n = next();
    await insert(pool, 'products', {
      id,
      code: n,
      name: 'Gel pen',
      slug: `gel-pen-${n}`,
      status,
      published_at: status === 'ACTIVE' ? new Date() : null,
      product_type: axis ? 'VARIABLE' : 'SIMPLE',
    });
    if (axis) {
      await insert(pool, 'product_variant_axes', {
        product_id: id,
        attribute_id: axis,
      });
    }
    return id;
  }

  interface VariantInput {
    productId: string;
    axis?: string;
    option?: string;
    sku?: string;
    signature?: string;
    price?: string;
  }

  async function addVariant(
    client: pg.PoolClient,
    input: VariantInput,
  ): Promise<string> {
    const id = randomUUID();
    const n = next();
    const { productId, axis, option } = input;
    const { rowCount } = await client.query(
      'select 1 from catalog.product_variants where product_id = $1 and is_default',
      [productId],
    );
    await insert(client, 'product_variants', {
      id,
      code: n,
      product_id: productId,
      sku: input.sku ?? `SKU-${n}`,
      combination_key: input.signature ?? (axis ? `${axis}:${option}` : ''),
      is_default: rowCount === 0,
    });
    if (axis) {
      await insert(client, 'variant_attribute_values', {
        variant_id: id,
        product_id: productId,
        attribute_id: axis,
        option_id: option,
      });
    }
    await insert(client, 'variant_prices', {
      variant_id: id,
      regular_price: input.price ?? '10.00',
    });
    return id;
  }

  const variant = (input: VariantInput) =>
    transaction((client) => addVariant(client, input));

  const violates = (constraint: string) =>
    expect.objectContaining({ constraint }) as unknown;

  it('refuses a duplicate SKU, whatever its case', async () => {
    await variant({ productId: await product(), sku: 'PEN-BLUE' });
    await expect(
      variant({ productId: await product(), sku: 'pen-blue' }),
    ).rejects.toEqual(violates('product_variants_sku_uq'));
  });

  it('refuses a second variant of the same combination', async () => {
    const colour = await attribute('Blue');
    const productId = await product('DRAFT', colour.id);
    const input = { productId, axis: colour.id, option: colour.options[0] };
    await variant(input);
    await expect(variant(input)).rejects.toEqual(
      violates('product_variants_combination_uq'),
    );
  });

  it('refuses a second variant of a product without axes', async () => {
    const productId = await product();
    await variant({ productId });
    await expect(variant({ productId })).rejects.toEqual(
      violates('product_variants_combination_uq'),
    );
  });

  it('refuses an option of another attribute', async () => {
    const colour = await attribute('Blue');
    const size = await attribute('A4');
    const productId = await product('DRAFT', colour.id);
    await expect(
      variant({ productId, axis: colour.id, option: size.options[0] }),
    ).rejects.toEqual(violates('variant_attribute_values_option_fk'));
  });

  it('refuses a signature that does not match the options', async () => {
    const colour = await attribute('Blue');
    const productId = await product('DRAFT', colour.id);
    await expect(
      variant({
        productId,
        axis: colour.id,
        option: colour.options[0],
        signature: 'something else',
      }),
    ).rejects.toEqual(violates('product_variants_options_check'));
  });

  const bare = (productId: string, isDefault = true) =>
    insert(pool, 'product_variants', {
      code: next(),
      product_id: productId,
      sku: `BARE-${next()}`,
      is_default: isDefault,
    });

  it('lets a draft hold a variant without a price, but not publish it', async () => {
    const productId = await product();
    await bare(productId);
    await expect(
      pool.query(
        `update catalog.products set status = 'ACTIVE', published_at = now() where id = $1`,
        [productId],
      ),
    ).rejects.toEqual(violates('product_variants_complete_check'));
  });

  it('refuses variants without a default one', async () => {
    await expect(bare(await product(), false)).rejects.toEqual(
      violates('product_variants_default_check'),
    );
  });

  it('refuses axes on a SIMPLE product', async () => {
    const colour = await attribute('Blue');
    await expect(
      insert(pool, 'product_variant_axes', {
        product_id: await product(),
        attribute_id: colour.id,
      }),
    ).rejects.toEqual(violates('products_simple_variant_check'));
  });

  it('refuses a VARIABLE product variant without axes', async () => {
    const productId = await product();
    await pool.query(
      `update catalog.products set product_type = 'VARIABLE' where id = $1`,
      [productId],
    );
    await expect(bare(productId)).rejects.toEqual(
      violates('product_variants_options_check'),
    );
  });

  it('refuses to publish a product without a variant', async () => {
    await expect(product('ACTIVE')).rejects.toEqual(
      violates('products_published_variant_check'),
    );
  });

  it('keeps one active variant when two requests race to switch both off', async () => {
    const colour = await attribute('Blue', 'Red');
    const productId = await product('DRAFT', colour.id);
    const ids = [
      await variant({ productId, axis: colour.id, option: colour.options[0] }),
      await variant({ productId, axis: colour.id, option: colour.options[1] }),
    ];
    await pool.query(
      `update catalog.products set status = 'ACTIVE', published_at = now() where id = $1`,
      [productId],
    );

    const results = await Promise.allSettled(
      ids.map((id) =>
        transaction((client) =>
          client.query(
            `update catalog.product_variants set status = 'INACTIVE' where id = $1`,
            [id],
          ),
        ),
      ),
    );

    expect(results.map((r) => r.status).sort()).toEqual([
      'fulfilled',
      'rejected',
    ]);
  });

  it('refuses prices and sale windows that make no sense', async () => {
    const productId = await product();
    await expect(variant({ productId, price: '-1.00' })).rejects.toEqual(
      violates('variant_prices_regular_check'),
    );
    const id = await variant({ productId, price: '10.00' });
    const set = (assignment: string) =>
      pool.query(
        `update catalog.variant_prices set ${assignment} where variant_id = $1`,
        [id],
      );
    const cases: [string, string][] = [
      ['sale_price = -1', 'variant_prices_sale_check'],
      ['sale_price = 10.01', 'variant_prices_sale_regular_check'],
      ['cost_price = -1', 'variant_prices_cost_check'],
      [`currency = 'taka'`, 'variant_prices_currency_check'],
      ['sale_start_at = now()', 'variant_prices_sale_dates_check'],
      [
        'sale_price = 9, sale_start_at = now(), sale_end_at = now()',
        'variant_prices_sale_window_check',
      ],
    ];
    for (const [assignment, constraint] of cases) {
      await expect(set(assignment)).rejects.toEqual(violates(constraint));
    }
  });

  it("refuses a picture of another product's variant", async () => {
    const id = await variant({ productId: await product() });
    await expect(
      insert(pool, 'product_media', {
        code: next(),
        product_id: await product(),
        variant_id: id,
        url: 'https://example.test/pen.jpg',
      }),
    ).rejects.toEqual(violates('product_media_variant_fk'));
  });

  async function category(parentId: string | null = null): Promise<string> {
    const id = randomUUID();
    const n = next();
    await insert(pool, 'categories', {
      id,
      code: n,
      parent_id: parentId,
      name: 'Pens',
      slug: `pens-${n}`,
    });
    return id;
  }

  const setParent = (id: string, parentId: string) => (db: pg.PoolClient) =>
    db.query('update catalog.categories set parent_id = $2 where id = $1', [
      id,
      parentId,
    ]);

  it('refuses unknown product types and statuses', async () => {
    const id = await product();
    const set = (assignment: string) =>
      pool.query(`update catalog.products set ${assignment} where id = $1`, [
        id,
      ]);
    await expect(set(`product_type = 'BUNDLE'`)).rejects.toEqual(
      violates('products_type_check'),
    );
    await expect(set(`status = 'draft'`)).rejects.toEqual(
      violates('products_status_check'),
    );
  });

  it('refuses an ACTIVE product without a publication time', async () => {
    const productId = await product();
    await variant({ productId });
    await expect(
      pool.query(
        `update catalog.products set status = 'ACTIVE' where id = $1`,
        [productId],
      ),
    ).rejects.toEqual(violates('products_published_at_check'));
  });

  it('allows several categories but one primary', async () => {
    const productId = await product();
    const link = async (primary: boolean) =>
      insert(pool, 'product_categories', {
        product_id: productId,
        category_id: await category(),
        is_primary: primary,
      });
    await link(true);
    await link(false);
    await expect(link(true)).rejects.toEqual(
      violates('product_categories_primary_uq'),
    );
  });

  it('allows one primary picture per product and per variant', async () => {
    const productId = await product();
    const variantId = await variant({ productId });
    const picture = (variant_id: string | null) =>
      insert(pool, 'product_media', {
        code: next(),
        product_id: productId,
        variant_id,
        url: 'https://example.test/pen.jpg',
        is_primary: true,
      });
    await picture(null);
    await picture(variantId);
    await expect(picture(null)).rejects.toEqual(
      violates('product_media_primary_uq'),
    );
    await expect(picture(variantId)).rejects.toEqual(
      violates('product_media_variant_primary_uq'),
    );
  });

  it('refuses to place a category below itself', async () => {
    const root = await category();
    const child = await category(root);
    const grandchild = await category(child);
    await expect(transaction(setParent(root, grandchild))).rejects.toEqual(
      violates('categories_loop_check'),
    );
  });

  it('refuses one of two racing moves that would form a loop', async () => {
    const [first, second] = [await category(), await category()];
    const results = await Promise.allSettled([
      transaction(setParent(first, second)),
      transaction(setParent(second, first)),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([
      'fulfilled',
      'rejected',
    ]);
  });

  it('loads a product with its brand, categories and media', async () => {
    const db = drizzle(pool, { schema });
    const [brand] = await db
      .insert(schema.catalogBrands)
      .values({ code: next(), name: 'Matador', slug: `matador-${next()}` })
      .returning();
    const parentId = await category();
    const childId = await category(parentId);
    const productId = await product();
    await db
      .update(schema.catalogProducts)
      .set({ brandId: brand.id })
      .where(eq(schema.catalogProducts.id, productId));
    await db
      .insert(schema.catalogProductCategories)
      .values({ productId, categoryId: childId, isPrimary: true });
    await db
      .insert(schema.catalogProductMedia)
      .values({ code: next(), productId, url: 'https://example.test/pen.jpg' });

    const found = await db.query.catalogProducts.findFirst({
      where: eq(schema.catalogProducts.id, productId),
      with: {
        brand: true,
        media: { with: { variant: true } },
        categoryLinks: { with: { category: { with: { parent: true } } } },
      },
    });

    expect(found?.brand?.name).toBe('Matador');
    expect(found?.media).toHaveLength(1);
    expect(found?.categoryLinks[0].category.parent).toMatchObject({
      id: parentId,
    });
  });

  it('fills the search vector from the name and tags', async () => {
    const productId = await product();
    await pool.query(
      `update catalog.products set tags = '{stationery}' where id = $1`,
      [productId],
    );
    const { rows } = await pool.query(
      `select 1 from catalog.products
        where id = $1 and search_vector @@ to_tsquery('simple', 'gel & stationery')`,
      [productId],
    );
    expect(rows).toHaveLength(1);
  });
});
