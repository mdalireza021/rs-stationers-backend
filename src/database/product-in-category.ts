import { sql, type SQL } from 'drizzle-orm';
import {
  catalogCategories as categories,
  catalogProductCategories as productCategories,
  catalogProducts as products,
} from './schema/product-catalog.js';

/** The product is in the category with this code, or in one below it. */
export const productInCategory = (categoryCode: number): SQL => sql`exists (
  select 1 from ${productCategories}
   where ${productCategories.productId} = ${products.id}
     and ${productCategories.categoryId} in (
       with recursive tree as (
         select id from ${categories}
          where ${categories.code} = ${categoryCode} and ${categories.deletedAt} is null
         union
         select c.id from ${categories} c join tree on c.parent_id = tree.id
          where c.deleted_at is null
       )
       select id from tree
     )
)`;
