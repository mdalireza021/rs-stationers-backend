-- The variant rules, replacing the version of 0008. Price and stock are now
-- needed only to publish (draft products' variants have neither), and the
-- rules for SIMPLE and VARIABLE products are added.
CREATE OR REPLACE FUNCTION "catalog".assert_product_rules(target uuid) RETURNS void AS $$
DECLARE
  product record;
  broken uuid;
  live integer;
  axes integer;
BEGIN
  SELECT status, product_type, deleted_at INTO product
    FROM "catalog"."products" WHERE id = target FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT count(*) INTO live FROM "catalog"."product_variants"
   WHERE product_id = target AND deleted_at IS NULL;
  SELECT count(*) INTO axes FROM "catalog"."product_variant_axes"
   WHERE product_id = target;

  IF product.status = 'ACTIVE' AND product.deleted_at IS NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM "catalog"."product_variants"
       WHERE product_id = target AND status = 'ACTIVE' AND deleted_at IS NULL
    ) THEN
      RAISE EXCEPTION 'ACTIVE product % has no active variant', target
        USING ERRCODE = 'check_violation', CONSTRAINT = 'products_published_variant_check';
    END IF;

    SELECT v.id INTO broken FROM "catalog"."product_variants" v
     WHERE v.product_id = target AND v.status = 'ACTIVE' AND v.deleted_at IS NULL
       AND (NOT EXISTS (SELECT 1 FROM "catalog"."variant_prices" p WHERE p.variant_id = v.id)
         OR NOT EXISTS (SELECT 1 FROM "catalog"."inventory" i WHERE i.variant_id = v.id))
     LIMIT 1;
    IF FOUND THEN
      RAISE EXCEPTION 'variant % has no price or no inventory row', broken
        USING ERRCODE = 'check_violation', CONSTRAINT = 'product_variants_complete_check';
    END IF;
  END IF;

  IF product.product_type = 'SIMPLE' AND (axes > 0 OR live > 1) THEN
    RAISE EXCEPTION 'SIMPLE product % takes one variant and no axes', target
      USING ERRCODE = 'check_violation', CONSTRAINT = 'products_simple_variant_check';
  END IF;

  IF live > 0 AND NOT EXISTS (
    SELECT 1 FROM "catalog"."product_variants"
     WHERE product_id = target AND is_default AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'product % has variants but no default one', target
      USING ERRCODE = 'check_violation', CONSTRAINT = 'product_variants_default_check';
  END IF;

  IF product.product_type = 'VARIABLE' AND live > 0 AND axes = 0 THEN
    RAISE EXCEPTION 'VARIABLE product % has variants but no axes', target
      USING ERRCODE = 'check_violation', CONSTRAINT = 'product_variants_options_check';
  END IF;

  SELECT v.id INTO broken FROM "catalog"."product_variants" v
   WHERE v.product_id = target AND v.deleted_at IS NULL
     AND (
       (SELECT count(*) FROM "catalog"."variant_attribute_values" o WHERE o.variant_id = v.id) <> axes
       OR v.combination_key <> coalesce(
         (SELECT string_agg(o.attribute_id::text || ':' || o.option_id::text, ',' ORDER BY o.attribute_id)
            FROM "catalog"."variant_attribute_values" o WHERE o.variant_id = v.id), '')
     )
   LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'variant % does not have exactly one matching option per axis', broken
      USING ERRCODE = 'check_violation', CONSTRAINT = 'product_variants_options_check';
  END IF;
END
$$ LANGUAGE plpgsql;
--> statement-breakpoint
DROP TRIGGER products_rules_trg ON "catalog"."products";
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER products_rules_trg
  AFTER INSERT OR UPDATE OF status, product_type, deleted_at ON "catalog"."products"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "catalog".check_product_rules();
--> statement-breakpoint
ALTER TRIGGER product_variant_attributes_rules_trg ON "catalog"."product_variant_axes"
  RENAME TO product_variant_axes_rules_trg;
--> statement-breakpoint
ALTER TRIGGER variant_option_values_rules_trg ON "catalog"."variant_attribute_values"
  RENAME TO variant_attribute_values_rules_trg;
