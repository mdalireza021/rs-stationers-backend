-- One-time removal of the old catalog data (docs/catalog-reset.md). Deletes
-- exactly the rows below, and aborts without changing anything if the database
-- holds different ones. Not a migration on purpose: no environment may delete
-- data by itself. Take and verify a backup first.
--
--   psql "$DATABASE_URL_UNPOOLED" -X -v ON_ERROR_STOP=1 -f scripts/catalog-reset/reset.sql
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout = '10s';
LOCK TABLE products, product_combinations, shopping_cart_items, categories, manufacturers
  IN SHARE ROW EXCLUSIVE MODE;

DO $$
BEGIN
  IF (SELECT array_agg(product_id ORDER BY product_id) FROM products)
       IS DISTINCT FROM ARRAY[1] THEN
    RAISE EXCEPTION 'products is not exactly {1}: review before deleting';
  END IF;
  IF (SELECT array_agg(id ORDER BY id) FROM shopping_cart_items)
       IS DISTINCT FROM ARRAY[1, 2, 3]
     OR EXISTS (SELECT 1 FROM shopping_cart_items WHERE product_id <> 1) THEN
    RAISE EXCEPTION 'cart lines are not exactly ids {1,2,3} of product 1: review before deleting';
  END IF;
  IF EXISTS (SELECT 1 FROM product_combinations)
     OR EXISTS (SELECT 1 FROM categories)
     OR EXISTS (SELECT 1 FROM manufacturers) THEN
    RAISE EXCEPTION 'combinations, categories or manufacturers are no longer empty';
  END IF;
END
$$;

-- Children first; no CASCADE statement.
DELETE FROM shopping_cart_items WHERE id IN (1, 2, 3);
DELETE FROM product_combinations WHERE product_id = 1;
DELETE FROM products WHERE product_id = 1;

\ir verify.sql
COMMIT;
