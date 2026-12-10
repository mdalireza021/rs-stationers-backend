-- The status values changed in 0007: an ACTIVE product needs an active variant.
CREATE OR REPLACE FUNCTION "catalog".assert_product_rules(target uuid) RETURNS void AS $$
DECLARE
  product record;
  broken uuid;
BEGIN
  SELECT status, deleted_at INTO product
    FROM "catalog"."products" WHERE id = target FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF product.status = 'ACTIVE' AND product.deleted_at IS NULL AND NOT EXISTS (
    SELECT 1 FROM "catalog"."product_variants"
     WHERE product_id = target AND active AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'ACTIVE product % has no active variant', target
      USING ERRCODE = 'check_violation', CONSTRAINT = 'products_published_variant_check';
  END IF;

  SELECT v.id INTO broken FROM "catalog"."product_variants" v
   WHERE v.product_id = target AND v.deleted_at IS NULL
     AND (NOT EXISTS (SELECT 1 FROM "catalog"."variant_prices" p WHERE p.variant_id = v.id)
       OR NOT EXISTS (SELECT 1 FROM "catalog"."inventory" i WHERE i.variant_id = v.id))
   LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'variant % has no price or no inventory row', broken
      USING ERRCODE = 'check_violation', CONSTRAINT = 'product_variants_complete_check';
  END IF;

  SELECT v.id INTO broken FROM "catalog"."product_variants" v
   WHERE v.product_id = target AND v.deleted_at IS NULL
     AND (
       (SELECT count(*) FROM "catalog"."variant_option_values" o WHERE o.variant_id = v.id)
         <> (SELECT count(*) FROM "catalog"."product_variant_attributes" a WHERE a.product_id = target)
       OR v.option_signature <> coalesce(
         (SELECT string_agg(o.attribute_id::text || ':' || o.option_id::text, ',' ORDER BY o.attribute_id)
            FROM "catalog"."variant_option_values" o WHERE o.variant_id = v.id), '')
     )
   LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'variant % does not have exactly one matching option per axis', broken
      USING ERRCODE = 'check_violation', CONSTRAINT = 'product_variants_options_check';
  END IF;
END
$$ LANGUAGE plpgsql;
--> statement-breakpoint
-- A category may not sit below itself. Walking up locks each ancestor, so two
-- transactions that move categories under each other cannot both succeed: one
-- waits and then sees the other's parent, or PostgreSQL aborts one of them.
CREATE FUNCTION "catalog".check_category_loop() RETURNS trigger AS $$
DECLARE
  ancestor uuid := NEW.parent_id;
  seen uuid[] := ARRAY[NEW.id];
BEGIN
  WHILE ancestor IS NOT NULL LOOP
    IF ancestor = ANY (seen) THEN
      RAISE EXCEPTION 'category % cannot be placed below itself', NEW.id
        USING ERRCODE = 'check_violation', CONSTRAINT = 'categories_loop_check';
    END IF;
    seen := seen || ancestor;
    SELECT parent_id INTO ancestor
      FROM "catalog"."categories" WHERE id = ancestor FOR NO KEY UPDATE;
  END LOOP;
  RETURN NEW;
END
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER categories_loop_trg
  BEFORE INSERT OR UPDATE OF parent_id ON "catalog"."categories"
  FOR EACH ROW EXECUTE FUNCTION "catalog".check_category_loop();
