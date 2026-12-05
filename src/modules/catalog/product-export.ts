import { csvList, type CsvColumn } from '../../common/csv/csv.js';
import type { ProductExportRow } from './product.repository.js';

/** The columns of the admin product export: one line per product. */
export const PRODUCT_EXPORT_COLUMNS: readonly CsvColumn<ProductExportRow>[] = [
  { header: 'productId', value: (product) => product.productId },
  { header: 'name', value: (product) => product.name },
  { header: 'sku', value: (product) => product.sku },
  { header: 'seName', value: (product) => product.seName },
  { header: 'published', value: (product) => product.published },
  { header: 'price', value: (product) => product.price },
  { header: 'oldPrice', value: (product) => product.oldPrice },
  { header: 'stockQuantity', value: (product) => product.stockQuantity },
  {
    // Empty for a product without attribute combinations.
    header: 'combinationStock',
    value: ({ combinations }) =>
      combinations?.length
        ? combinations.reduce(
            (sum, { stockQuantity }) => sum + stockQuantity,
            0,
          )
        : null,
  },
  { header: 'categoryIds', value: (product) => csvList(product.categoryIds) },
  {
    header: 'manufacturerIds',
    value: (product) => csvList(product.manufacturerIds),
  },
  { header: 'showOnHomepage', value: (product) => product.showOnHomepage },
  { header: 'markAsNew', value: (product) => product.markAsNew },
  { header: 'isFreeShipping', value: (product) => product.isFreeShipping },
  { header: 'createdAt', value: (product) => product.createdAt },
  { header: 'updatedAt', value: (product) => product.updatedAt },
];
