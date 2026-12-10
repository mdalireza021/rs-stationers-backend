CREATE SCHEMA "catalog";
--> statement-breakpoint
CREATE TABLE "catalog"."attribute_options" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" integer NOT NULL,
	"attribute_id" uuid NOT NULL,
	"input_type" text DEFAULT 'select' NOT NULL,
	"value" text NOT NULL,
	"swatch_hex" text,
	"display_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attribute_options_code_uq" UNIQUE("code"),
	CONSTRAINT "attribute_options_id_attribute_uq" UNIQUE("id","attribute_id"),
	CONSTRAINT "attribute_options_type_check" CHECK ("catalog"."attribute_options"."input_type" = 'select'),
	CONSTRAINT "attribute_options_swatch_check" CHECK ("catalog"."attribute_options"."swatch_hex" ~ '^#[0-9A-Fa-f]{6}$')
);
--> statement-breakpoint
CREATE TABLE "catalog"."attributes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" integer NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"input_type" text NOT NULL,
	"unit" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attributes_code_uq" UNIQUE("code"),
	CONSTRAINT "attributes_key_uq" UNIQUE("key"),
	CONSTRAINT "attributes_id_type_uq" UNIQUE("id","input_type"),
	CONSTRAINT "attributes_key_check" CHECK ("catalog"."attributes"."key" ~ '^[a-z][a-z0-9_]*$'),
	CONSTRAINT "attributes_input_type_check" CHECK ("catalog"."attributes"."input_type" in ('text', 'number', 'boolean', 'select'))
);
--> statement-breakpoint
CREATE TABLE "catalog"."brands" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" integer NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"description" text,
	"image_url" text,
	"published" boolean DEFAULT true NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"meta_title" text,
	"meta_description" text,
	"meta_keywords" text,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "brands_code_uq" UNIQUE("code"),
	CONSTRAINT "brands_slug_uq" UNIQUE("slug"),
	CONSTRAINT "brands_slug_check" CHECK ("catalog"."brands"."slug" <> '' and "catalog"."brands"."slug" = lower("catalog"."brands"."slug") and "catalog"."brands"."slug" !~ '[[:space:]/?#]')
);
--> statement-breakpoint
CREATE TABLE "catalog"."categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" integer NOT NULL,
	"parent_id" uuid,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"description" text,
	"image_url" text,
	"published" boolean DEFAULT true NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"show_on_homepage" boolean DEFAULT false NOT NULL,
	"include_in_top_menu" boolean DEFAULT true NOT NULL,
	"meta_title" text,
	"meta_description" text,
	"meta_keywords" text,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "categories_code_uq" UNIQUE("code"),
	CONSTRAINT "categories_slug_uq" UNIQUE("slug"),
	CONSTRAINT "categories_slug_check" CHECK ("catalog"."categories"."slug" <> '' and "catalog"."categories"."slug" = lower("catalog"."categories"."slug") and "catalog"."categories"."slug" !~ '[[:space:]/?#]'),
	CONSTRAINT "categories_parent_check" CHECK ("catalog"."categories"."parent_id" <> "catalog"."categories"."id")
);
--> statement-breakpoint
CREATE TABLE "catalog"."category_attributes" (
	"category_id" uuid NOT NULL,
	"attribute_id" uuid NOT NULL,
	"usage" text NOT NULL,
	"is_required" boolean DEFAULT false NOT NULL,
	"is_filterable" boolean DEFAULT false NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "category_attributes_pk" PRIMARY KEY("category_id","attribute_id"),
	CONSTRAINT "category_attributes_usage_check" CHECK ("catalog"."category_attributes"."usage" in ('specification', 'variant'))
);
--> statement-breakpoint
CREATE TABLE "catalog"."inventory" (
	"variant_id" uuid PRIMARY KEY NOT NULL,
	"quantity" integer DEFAULT 0 NOT NULL,
	"low_stock_threshold" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_quantity_check" CHECK ("catalog"."inventory"."quantity" >= 0),
	CONSTRAINT "inventory_threshold_check" CHECK ("catalog"."inventory"."low_stock_threshold" >= 0)
);
--> statement-breakpoint
CREATE TABLE "catalog"."inventory_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"variant_id" uuid NOT NULL,
	"delta" integer NOT NULL,
	"quantity_after" integer NOT NULL,
	"reason" text NOT NULL,
	"order_id" integer,
	"actor_customer_id" integer,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_movements_delta_check" CHECK ("catalog"."inventory_movements"."delta" <> 0),
	CONSTRAINT "inventory_movements_after_check" CHECK ("catalog"."inventory_movements"."quantity_after" >= 0),
	CONSTRAINT "inventory_movements_reason_check" CHECK ("catalog"."inventory_movements"."reason" in ('initial', 'restock', 'adjustment', 'order', 'cancellation', 'return'))
);
--> statement-breakpoint
CREATE TABLE "catalog"."product_attribute_values" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"attribute_id" uuid NOT NULL,
	"input_type" text NOT NULL,
	"option_id" uuid,
	"value_text" text,
	"value_number" numeric(14, 4),
	"value_boolean" boolean,
	"display_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "product_attribute_values_uq" UNIQUE NULLS NOT DISTINCT("product_id","attribute_id","option_id"),
	CONSTRAINT "product_attribute_values_value_check" CHECK (num_nonnulls("catalog"."product_attribute_values"."option_id", "catalog"."product_attribute_values"."value_text", "catalog"."product_attribute_values"."value_number", "catalog"."product_attribute_values"."value_boolean") = 1 and case "catalog"."product_attribute_values"."input_type" when 'select' then "catalog"."product_attribute_values"."option_id" is not null when 'text' then "catalog"."product_attribute_values"."value_text" is not null when 'number' then "catalog"."product_attribute_values"."value_number" is not null when 'boolean' then "catalog"."product_attribute_values"."value_boolean" is not null else false end)
);
--> statement-breakpoint
CREATE TABLE "catalog"."product_categories" (
	"product_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	CONSTRAINT "product_categories_pk" PRIMARY KEY("product_id","category_id")
);
--> statement-breakpoint
CREATE TABLE "catalog"."product_images" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"variant_id" uuid,
	"url" text NOT NULL,
	"thumb_url" text,
	"full_size_url" text,
	"alt_text" text,
	"title" text,
	"display_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "catalog"."product_slug_history" (
	"slug" text PRIMARY KEY NOT NULL,
	"product_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "catalog"."product_variant_attributes" (
	"product_id" uuid NOT NULL,
	"attribute_id" uuid NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "product_variant_attributes_pk" PRIMARY KEY("product_id","attribute_id")
);
--> statement-breakpoint
CREATE TABLE "catalog"."product_variants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" integer NOT NULL,
	"product_id" uuid NOT NULL,
	"sku" text NOT NULL,
	"barcode" text,
	"option_signature" text DEFAULT '' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"weight_grams" integer,
	"order_minimum_quantity" integer DEFAULT 1 NOT NULL,
	"order_maximum_quantity" integer DEFAULT 10000 NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_variants_code_uq" UNIQUE("code"),
	CONSTRAINT "product_variants_id_product_uq" UNIQUE("id","product_id"),
	CONSTRAINT "product_variants_sku_check" CHECK ("catalog"."product_variants"."sku" <> '' and "catalog"."product_variants"."sku" = btrim("catalog"."product_variants"."sku")),
	CONSTRAINT "product_variants_weight_check" CHECK ("catalog"."product_variants"."weight_grams" >= 0),
	CONSTRAINT "product_variants_order_quantity_check" CHECK ("catalog"."product_variants"."order_minimum_quantity" >= 1 and "catalog"."product_variants"."order_maximum_quantity" >= "catalog"."product_variants"."order_minimum_quantity")
);
--> statement-breakpoint
CREATE TABLE "catalog"."products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" integer NOT NULL,
	"brand_id" uuid,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"short_description" text,
	"full_description" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"is_free_shipping" boolean DEFAULT false NOT NULL,
	"delivery_estimate" text,
	"show_on_homepage" boolean DEFAULT false NOT NULL,
	"mark_as_new" boolean DEFAULT false NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"meta_title" text,
	"meta_description" text,
	"meta_keywords" text,
	"search_vector" "tsvector",
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "products_code_uq" UNIQUE("code"),
	CONSTRAINT "products_slug_uq" UNIQUE("slug"),
	CONSTRAINT "products_slug_check" CHECK ("catalog"."products"."slug" <> '' and "catalog"."products"."slug" = lower("catalog"."products"."slug") and "catalog"."products"."slug" !~ '[[:space:]/?#]'),
	CONSTRAINT "products_status_check" CHECK ("catalog"."products"."status" in ('draft', 'published', 'archived'))
);
--> statement-breakpoint
CREATE TABLE "catalog"."variant_option_values" (
	"variant_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"attribute_id" uuid NOT NULL,
	"option_id" uuid NOT NULL,
	CONSTRAINT "variant_option_values_pk" PRIMARY KEY("variant_id","attribute_id")
);
--> statement-breakpoint
CREATE TABLE "catalog"."variant_prices" (
	"variant_id" uuid PRIMARY KEY NOT NULL,
	"price" numeric(12, 2) NOT NULL,
	"compare_at_price" numeric(12, 2),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "variant_prices_price_check" CHECK ("catalog"."variant_prices"."price" >= 0),
	CONSTRAINT "variant_prices_compare_at_check" CHECK ("catalog"."variant_prices"."compare_at_price" >= "catalog"."variant_prices"."price")
);
--> statement-breakpoint
ALTER TABLE "catalog"."attribute_options" ADD CONSTRAINT "attribute_options_attribute_fk" FOREIGN KEY ("attribute_id","input_type") REFERENCES "catalog"."attributes"("id","input_type") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."categories" ADD CONSTRAINT "categories_parent_id_categories_id_fk" FOREIGN KEY ("parent_id") REFERENCES "catalog"."categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."category_attributes" ADD CONSTRAINT "category_attributes_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "catalog"."categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."category_attributes" ADD CONSTRAINT "category_attributes_attribute_id_attributes_id_fk" FOREIGN KEY ("attribute_id") REFERENCES "catalog"."attributes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."inventory" ADD CONSTRAINT "inventory_variant_id_product_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "catalog"."product_variants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."inventory_movements" ADD CONSTRAINT "inventory_movements_variant_id_product_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "catalog"."product_variants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."inventory_movements" ADD CONSTRAINT "inventory_movements_order_id_orders_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("order_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."product_attribute_values" ADD CONSTRAINT "product_attribute_values_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "catalog"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."product_attribute_values" ADD CONSTRAINT "product_attribute_values_attribute_fk" FOREIGN KEY ("attribute_id","input_type") REFERENCES "catalog"."attributes"("id","input_type") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."product_attribute_values" ADD CONSTRAINT "product_attribute_values_option_fk" FOREIGN KEY ("option_id","attribute_id") REFERENCES "catalog"."attribute_options"("id","attribute_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."product_categories" ADD CONSTRAINT "product_categories_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "catalog"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."product_categories" ADD CONSTRAINT "product_categories_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "catalog"."categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."product_images" ADD CONSTRAINT "product_images_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "catalog"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."product_images" ADD CONSTRAINT "product_images_variant_fk" FOREIGN KEY ("variant_id","product_id") REFERENCES "catalog"."product_variants"("id","product_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."product_slug_history" ADD CONSTRAINT "product_slug_history_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "catalog"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."product_variant_attributes" ADD CONSTRAINT "product_variant_attributes_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "catalog"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."product_variant_attributes" ADD CONSTRAINT "product_variant_attributes_attribute_id_attributes_id_fk" FOREIGN KEY ("attribute_id") REFERENCES "catalog"."attributes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."product_variants" ADD CONSTRAINT "product_variants_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "catalog"."products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."products" ADD CONSTRAINT "products_brand_id_brands_id_fk" FOREIGN KEY ("brand_id") REFERENCES "catalog"."brands"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."variant_option_values" ADD CONSTRAINT "variant_option_values_variant_fk" FOREIGN KEY ("variant_id","product_id") REFERENCES "catalog"."product_variants"("id","product_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."variant_option_values" ADD CONSTRAINT "variant_option_values_axis_fk" FOREIGN KEY ("product_id","attribute_id") REFERENCES "catalog"."product_variant_attributes"("product_id","attribute_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."variant_option_values" ADD CONSTRAINT "variant_option_values_option_fk" FOREIGN KEY ("option_id","attribute_id") REFERENCES "catalog"."attribute_options"("id","attribute_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."variant_prices" ADD CONSTRAINT "variant_prices_variant_id_product_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "catalog"."product_variants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "attribute_options_value_uq" ON "catalog"."attribute_options" USING btree ("attribute_id",lower("value"));--> statement-breakpoint
CREATE INDEX "categories_parent_idx" ON "catalog"."categories" USING btree ("parent_id","display_order");--> statement-breakpoint
CREATE INDEX "category_attributes_attribute_idx" ON "catalog"."category_attributes" USING btree ("attribute_id");--> statement-breakpoint
CREATE INDEX "inventory_movements_variant_idx" ON "catalog"."inventory_movements" USING btree ("variant_id","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "inventory_movements_order_idx" ON "catalog"."inventory_movements" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "product_attribute_values_filter_idx" ON "catalog"."product_attribute_values" USING btree ("attribute_id","option_id");--> statement-breakpoint
CREATE UNIQUE INDEX "product_categories_primary_uq" ON "catalog"."product_categories" USING btree ("product_id") WHERE "catalog"."product_categories"."is_primary";--> statement-breakpoint
CREATE INDEX "product_categories_category_idx" ON "catalog"."product_categories" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "product_images_product_idx" ON "catalog"."product_images" USING btree ("product_id","display_order");--> statement-breakpoint
CREATE INDEX "product_images_variant_idx" ON "catalog"."product_images" USING btree ("variant_id");--> statement-breakpoint
CREATE INDEX "product_slug_history_product_idx" ON "catalog"."product_slug_history" USING btree ("product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "product_variants_sku_uq" ON "catalog"."product_variants" USING btree (upper("sku"));--> statement-breakpoint
CREATE UNIQUE INDEX "product_variants_combination_uq" ON "catalog"."product_variants" USING btree ("product_id","option_signature") WHERE "catalog"."product_variants"."deleted_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "product_variants_default_uq" ON "catalog"."product_variants" USING btree ("product_id") WHERE "catalog"."product_variants"."is_default" and "catalog"."product_variants"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "product_variants_product_idx" ON "catalog"."product_variants" USING btree ("product_id","position");--> statement-breakpoint
CREATE INDEX "products_brand_idx" ON "catalog"."products" USING btree ("brand_id");--> statement-breakpoint
CREATE INDEX "products_status_order_idx" ON "catalog"."products" USING btree ("status","display_order");--> statement-breakpoint
CREATE INDEX "products_search_idx" ON "catalog"."products" USING gin ("search_vector");--> statement-breakpoint
CREATE INDEX "products_tags_idx" ON "catalog"."products" USING gin ("tags");--> statement-breakpoint
CREATE INDEX "variant_option_values_option_idx" ON "catalog"."variant_option_values" USING btree ("option_id");--> statement-breakpoint
CREATE INDEX "variant_prices_price_idx" ON "catalog"."variant_prices" USING btree ("price");