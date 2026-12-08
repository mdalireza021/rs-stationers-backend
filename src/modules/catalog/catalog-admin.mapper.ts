import { AttributeControlType } from './schemas/attribute-control-type.js';
import type { CategoryInput } from './category.repository.js';
import type { ManufacturerInput } from './manufacturer.repository.js';
import type { ProductInput } from './product.repository.js';
import {
  type ProductReplacement,
  withStoredValues,
} from './product-replacement.js';
import type { Category } from './schemas/category.schema.js';
import type { Manufacturer } from './schemas/manufacturer.schema.js';
import type { Product } from './schemas/product.schema.js';
import type {
  AdminCategoryDto,
  CategoryFormDto,
} from './dto/admin/admin-category.dto.js';
import type {
  AdminManufacturerDto,
  ManufacturerFormDto,
} from './dto/admin/admin-manufacturer.dto.js';
import type {
  AdminProductDto,
  AdminProductSummaryDto,
  ProductFormDto,
} from './dto/admin/admin-product.dto.js';

/**
 * Admin forms to what is stored, with every default the form left out, so a
 * PUT replaces the whole item, except what a product edit keeps (see
 * `toProductReplacement`). `seName` is already slugified.
 */

export function toCategoryInput(
  form: CategoryFormDto,
  seName: string,
): CategoryInput {
  return {
    name: form.name.trim(),
    seName,
    description: form.description ?? null,
    parentCategoryId: form.parentCategoryId ?? null,
    pictureUrl: form.pictureUrl ?? null,
    published: form.published ?? true,
    displayOrder: form.displayOrder ?? 0,
    showOnHomepage: form.showOnHomepage ?? false,
    includeInTopMenu: form.includeInTopMenu ?? true,
  };
}

export function toManufacturerInput(
  form: ManufacturerFormDto,
  seName: string,
): ManufacturerInput {
  return {
    name: form.name.trim(),
    seName,
    description: form.description ?? null,
    pictureUrl: form.pictureUrl ?? null,
    published: form.published ?? true,
    displayOrder: form.displayOrder ?? 0,
  };
}

/** A new product from its form: published, with no stock unless given. */
export function toProductInput(
  form: ProductFormDto,
  seName: string,
): ProductInput {
  return withStoredValues(toProductReplacement(form, seName), null);
}

/**
 * A product form with every other default filled in. `published` and stock
 * stay null when left out, so an edit keeps the stored values.
 */
export function toProductReplacement(
  form: ProductFormDto,
  seName: string,
): ProductReplacement {
  return {
    name: form.name.trim(),
    seName,
    published: form.published ?? null,
    shortDescription: form.shortDescription ?? null,
    fullDescription: form.fullDescription ?? null,
    sku: form.sku ?? null,
    price: form.price,
    oldPrice: form.oldPrice ?? null,
    stockQuantity: form.stockQuantity ?? null,
    orderMinimumQuantity: form.orderMinimumQuantity ?? 1,
    orderMaximumQuantity: form.orderMaximumQuantity ?? 10000,
    disableBuyButton: form.disableBuyButton ?? false,
    isFreeShipping: form.isFreeShipping ?? false,
    deliveryDate: form.deliveryDate ?? null,
    categoryIds: [...new Set(form.categoryIds ?? [])],
    manufacturerIds: [...new Set(form.manufacturerIds ?? [])],
    tags: [...new Set((form.tags ?? []).map((tag) => tag.trim()))],
    showOnHomepage: form.showOnHomepage ?? false,
    markAsNew: form.markAsNew ?? false,
    displayOrder: form.displayOrder ?? 0,
    pictures: (form.pictures ?? []).map((picture) => ({
      pictureId: picture.pictureId,
      imageUrl: picture.imageUrl,
      thumbImageUrl: picture.thumbImageUrl ?? null,
      fullSizeImageUrl: picture.fullSizeImageUrl ?? null,
      title: picture.title ?? null,
      alternateText: picture.alternateText ?? null,
      displayOrder: picture.displayOrder ?? 0,
    })),
    specifications: (form.specifications ?? []).map((specification) => ({
      name: specification.name.trim(),
      value: specification.value.trim(),
      displayOrder: specification.displayOrder ?? 0,
    })),
    attributes: (form.attributes ?? []).map((attribute) => ({
      attributeId: attribute.attributeId,
      name: attribute.name.trim(),
      controlType: attribute.controlType ?? AttributeControlType.DropdownList,
      isRequired: attribute.isRequired ?? false,
      displayOrder: attribute.displayOrder ?? 0,
      values: attribute.values.map((value) => ({
        valueId: value.valueId,
        name: value.name.trim(),
        colorRgb: value.colorRgb ?? null,
        priceAdjustment: value.priceAdjustment ?? 0,
        isPreSelected: value.isPreSelected ?? false,
        pictureId: value.pictureId ?? null,
        displayOrder: value.displayOrder ?? 0,
      })),
    })),
    // The schema sets `attributesKey` from the values when it validates.
    combinations: (form.combinations ?? []).map((combination) => ({
      attributes: combination.attributes.map(({ attributeId, valueId }) => ({
        attributeId,
        valueId,
      })),
      attributesKey: '',
      sku: combination.sku ?? null,
      stockQuantity: combination.stockQuantity ?? null,
      overriddenPrice: combination.overriddenPrice ?? null,
      overriddenOldPrice: combination.overriddenOldPrice ?? null,
      pictureId: combination.pictureId ?? null,
    })),
  };
}

export function toAdminCategoryDto(category: Category): AdminCategoryDto {
  return {
    categoryId: category.categoryId,
    name: category.name,
    seName: category.seName,
    description: category.description,
    parentCategoryId: category.parentCategoryId,
    pictureUrl: category.pictureUrl,
    published: category.published,
    displayOrder: category.displayOrder,
    showOnHomepage: category.showOnHomepage,
    includeInTopMenu: category.includeInTopMenu,
    createdAt: category.createdAt ?? null,
    updatedAt: category.updatedAt ?? null,
  };
}

export function toAdminManufacturerDto(
  manufacturer: Manufacturer,
): AdminManufacturerDto {
  return {
    manufacturerId: manufacturer.manufacturerId,
    name: manufacturer.name,
    seName: manufacturer.seName,
    description: manufacturer.description,
    pictureUrl: manufacturer.pictureUrl,
    published: manufacturer.published,
    displayOrder: manufacturer.displayOrder,
    createdAt: manufacturer.createdAt ?? null,
    updatedAt: manufacturer.updatedAt ?? null,
  };
}

export function toAdminProductDto(product: Product): AdminProductDto {
  return {
    productId: product.productId,
    name: product.name,
    seName: product.seName,
    published: product.published,
    shortDescription: product.shortDescription,
    fullDescription: product.fullDescription,
    sku: product.sku,
    price: product.price,
    oldPrice: product.oldPrice,
    stockQuantity: product.stockQuantity,
    orderMinimumQuantity: product.orderMinimumQuantity,
    orderMaximumQuantity: product.orderMaximumQuantity,
    disableBuyButton: product.disableBuyButton,
    isFreeShipping: product.isFreeShipping,
    deliveryDate: product.deliveryDate,
    categoryIds: [...product.categoryIds],
    manufacturerIds: [...product.manufacturerIds],
    tags: [...product.tags],
    showOnHomepage: product.showOnHomepage,
    markAsNew: product.markAsNew,
    displayOrder: product.displayOrder,
    pictures: product.pictures.map((picture) => ({ ...picture })),
    specifications: product.specifications.map((specification) => ({
      ...specification,
    })),
    attributes: product.attributes.map((attribute) => ({
      ...attribute,
      values: attribute.values.map((value) => ({ ...value })),
    })),
    combinations: product.combinations.map((combination) => ({
      ...combination,
      attributes: combination.attributes.map((pair) => ({ ...pair })),
    })),
    createdAt: product.createdAt ?? null,
    updatedAt: product.updatedAt ?? null,
  };
}

export function toAdminProductSummaryDto(
  product: Product,
): AdminProductSummaryDto {
  const hasCombinations = product.combinations.length > 0;
  return {
    productId: product.productId,
    name: product.name,
    seName: product.seName,
    sku: product.sku,
    price: product.price,
    published: product.published,
    stockQuantity: hasCombinations
      ? product.combinations.reduce(
          (total, combination) => total + combination.stockQuantity,
          0,
        )
      : product.stockQuantity,
    hasCombinations,
    categoryIds: [...product.categoryIds],
    manufacturerIds: [...product.manufacturerIds],
    updatedAt: product.updatedAt ?? null,
  };
}
