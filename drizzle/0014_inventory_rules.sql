-- The one location in use. Further warehouses are added beside it.
INSERT INTO "catalog"."inventory_locations" (key, name, is_default)
VALUES ('MAIN', 'Main store', true)
ON CONFLICT (key) DO NOTHING;
--> statement-breakpoint
-- As in 0011, but publishing needs a price only: a variant with no stock
-- record is out of stock.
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
       AND NOT EXISTS (SELECT 1 FROM "catalog"."variant_prices" p WHERE p.variant_id = v.id)
     LIMIT 1;
    IF FOUND THEN
      RAISE EXCEPTION 'variant % has no price', broken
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
-- Stock history is never changed.
CREATE FUNCTION "catalog".refuse_movement_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'inventory movements are append-only'
    USING ERRCODE = 'check_violation', CONSTRAINT = 'inventory_movements_append_only';
END
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER inventory_movements_append_only_trg
  BEFORE UPDATE OR DELETE ON "catalog"."inventory_movements"
  FOR EACH ROW EXECUTE FUNCTION "catalog".refuse_movement_change();
--> statement-breakpoint
-- A variant with held units cannot be deleted. Reserving locks the variant
-- row, so the two cannot slip past each other.
CREATE FUNCTION "catalog".refuse_reserved_variant_delete() RETURNS trigger AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "catalog"."inventory_levels"
     WHERE variant_id = NEW.id AND reserved_qty > 0
  ) THEN
    RAISE EXCEPTION 'variant % has reserved stock', NEW.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'product_variants_reserved_check';
  END IF;
  RETURN NEW;
END
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER product_variants_reserved_trg
  BEFORE UPDATE OF deleted_at ON "catalog"."product_variants"
  FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
  EXECUTE FUNCTION "catalog".refuse_reserved_variant_delete();
