import { sneaker } from '../../../test/fixtures/catalog.fixtures.js';
import {
  toAdminProductDto,
  toAdminProductSummaryDto,
  toCategoryInput,
  toProductInput,
  toProductReplacement,
} from './catalog-admin.mapper.js';
import { AttributeControlType } from './schemas/attribute-control-type.js';

describe('toProductInput', () => {
  it('fills every default the form leaves out, so a PUT replaces the product', () => {
    expect(
      toProductInput(
        {
          name: ' Pencil ',
          price: 10,
          tags: ['school ', 'school'],
          categoryIds: [4, 4],
          attributes: [
            {
              attributeId: 1,
              name: 'Lead',
              values: [{ valueId: 1, name: 'HB' }],
            },
          ],
          combinations: [{ attributes: [{ attributeId: 1, valueId: 1 }] }],
        },
        'pencil',
      ),
    ).toStrictEqual({
      name: 'Pencil',
      seName: 'pencil',
      published: true,
      shortDescription: null,
      fullDescription: null,
      sku: null,
      price: 10,
      oldPrice: null,
      stockQuantity: 0,
      orderMinimumQuantity: 1,
      orderMaximumQuantity: 10000,
      disableBuyButton: false,
      isFreeShipping: false,
      deliveryDate: null,
      categoryIds: [4],
      manufacturerIds: [],
      tags: ['school'],
      showOnHomepage: false,
      markAsNew: false,
      displayOrder: 0,
      pictures: [],
      specifications: [],
      attributes: [
        {
          attributeId: 1,
          name: 'Lead',
          controlType: AttributeControlType.DropdownList,
          isRequired: false,
          displayOrder: 0,
          values: [
            {
              valueId: 1,
              name: 'HB',
              colorRgb: null,
              priceAdjustment: 0,
              isPreSelected: false,
              pictureId: null,
              displayOrder: 0,
            },
          ],
        },
      ],
      combinations: [
        {
          attributes: [{ attributeId: 1, valueId: 1 }],
          attributesKey: '',
          sku: null,
          stockQuantity: 0,
          overriddenPrice: null,
          overriddenOldPrice: null,
          pictureId: null,
        },
      ],
    });
  });
});

describe('toProductReplacement', () => {
  it('leaves published and stock null when the form leaves them out, so an edit keeps them', () => {
    const replacement = toProductReplacement(
      {
        name: 'Pencil',
        price: 10,
        attributes: [
          {
            attributeId: 1,
            name: 'Lead',
            values: [{ valueId: 1, name: 'HB' }],
          },
        ],
        combinations: [
          { attributes: [{ attributeId: 1, valueId: 1 }] },
          { attributes: [{ attributeId: 1, valueId: 1 }], stockQuantity: 0 },
        ],
      },
      'pencil',
    );

    expect(replacement).toMatchObject({
      published: null,
      stockQuantity: null,
      orderMaximumQuantity: 10000,
    });
    expect(replacement.combinations.map((c) => c.stockQuantity)).toEqual([
      null,
      0,
    ]);
    expect(
      toProductReplacement(
        { name: 'Pencil', price: 10, published: false, stockQuantity: 5 },
        'pencil',
      ),
    ).toMatchObject({ published: false, stockQuantity: 5 });
  });
});

it('fills the defaults of a category form', () => {
  expect(toCategoryInput({ name: 'Pens' }, 'pens')).toStrictEqual({
    name: 'Pens',
    seName: 'pens',
    description: null,
    parentCategoryId: null,
    pictureUrl: null,
    published: true,
    displayOrder: 0,
    showOnHomepage: false,
    includeInTopMenu: true,
  });
});

it('shows the admin everything stored but the soft-delete flag', () => {
  const product = sneaker({ createdAt: new Date('2026-12-01T00:00:00Z') });
  const dto = toAdminProductDto(product);

  expect(dto).not.toHaveProperty('deleted');
  expect(dto).toMatchObject({
    productId: 1001,
    categoryIds: [2],
    createdAt: new Date('2026-12-01T00:00:00Z'),
    updatedAt: null,
  });
  expect(dto.combinations[0]).toMatchObject({ attributesKey: '1:11|2:21' });
});

it('totals the stock of the combinations in the admin list', () => {
  expect(toAdminProductSummaryDto(sneaker())).toMatchObject({
    stockQuantity: 35,
    hasCombinations: true,
  });
});
