-- Keeps catalog.products.search_vector current. SKUs belong to variants and
-- are searched through their own index.
CREATE FUNCTION "catalog".products_search_vector_update() RETURNS trigger AS $$
BEGIN
  NEW.search_vector :=
    setweight(to_tsvector('simple', coalesce(NEW.name, '')), 'A') ||
    setweight(to_tsvector('simple', array_to_string(NEW.tags, ' ')), 'B') ||
    setweight(to_tsvector('simple', coalesce(NEW.short_description, '')), 'D');
  RETURN NEW;
END
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER products_search_vector_trg
  BEFORE INSERT OR UPDATE OF name, tags, short_description ON "catalog"."products"
  FOR EACH ROW EXECUTE FUNCTION "catalog".products_search_vector_update();
--> statement-breakpoint
-- The rules of a whole product, checked when the transaction commits so its
-- rows can be written in any order. The lock on the product row makes two
-- transactions that change the same product check one after the other (without
-- it, each could deactivate one of the last two variants).
CREATE FUNCTION "catalog".assert_product_rules(target uuid) RETURNS void AS $$
DECLARE
  product record;
  broken uuid;
BEGIN
  SELECT status, deleted_at INTO product
    FROM "catalog"."products" WHERE id = target FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF product.status = 'published' AND product.deleted_at IS NULL AND NOT EXISTS (
    SELECT 1 FROM "catalog"."product_variants"
     WHERE product_id = target AND active AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'published product % has no active variant', target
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
-- For rows of products (id), or of a table with product_id.
CREATE FUNCTION "catalog".check_product_rules() RETURNS trigger AS $$
DECLARE
  key text := CASE TG_TABLE_NAME WHEN 'products' THEN 'id' ELSE 'product_id' END;
BEGIN
  IF TG_OP <> 'DELETE' THEN
    PERFORM "catalog".assert_product_rules((to_jsonb(NEW) ->> key)::uuid);
  END IF;
  IF TG_OP <> 'INSERT' THEN
    PERFORM "catalog".assert_product_rules((to_jsonb(OLD) ->> key)::uuid);
  END IF;
  RETURN NULL;
END
$$ LANGUAGE plpgsql;
--> statement-breakpoint
-- For rows that only know their variant (price, inventory).
CREATE FUNCTION "catalog".check_variant_rules() RETURNS trigger AS $$
BEGIN
  PERFORM "catalog".assert_product_rules(product_id)
     FROM "catalog"."product_variants" WHERE id = OLD.variant_id;
  RETURN NULL;
END
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER products_rules_trg
  AFTER INSERT OR UPDATE OF status, deleted_at ON "catalog"."products"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "catalog".check_product_rules();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER product_variants_rules_trg
  AFTER INSERT OR UPDATE OR DELETE ON "catalog"."product_variants"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "catalog".check_product_rules();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER product_variant_attributes_rules_trg
  AFTER INSERT OR UPDATE OR DELETE ON "catalog"."product_variant_attributes"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "catalog".check_product_rules();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER variant_option_values_rules_trg
  AFTER INSERT OR UPDATE OR DELETE ON "catalog"."variant_option_values"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "catalog".check_product_rules();
--> statement-breakpoint
-- Not on a change of quantity or price: checkout must stay a single row update.
CREATE CONSTRAINT TRIGGER variant_prices_rules_trg
  AFTER DELETE OR UPDATE OF variant_id ON "catalog"."variant_prices"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "catalog".check_variant_rules();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER inventory_rules_trg
  AFTER DELETE OR UPDATE OF variant_id ON "catalog"."inventory"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "catalog".check_variant_rules();
