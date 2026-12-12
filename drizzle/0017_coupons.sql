CREATE TABLE "coupon_categories" (
	"coupon_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	CONSTRAINT "coupon_categories_pk" PRIMARY KEY("coupon_id","category_id")
);
--> statement-breakpoint
CREATE TABLE "coupon_customers" (
	"coupon_id" uuid NOT NULL,
	"customer_id" integer NOT NULL,
	CONSTRAINT "coupon_customers_pk" PRIMARY KEY("coupon_id","customer_id")
);
--> statement-breakpoint
CREATE TABLE "coupon_products" (
	"coupon_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	CONSTRAINT "coupon_products_pk" PRIMARY KEY("coupon_id","product_id")
);
--> statement-breakpoint
CREATE TABLE "coupon_redemption_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"redemption_id" uuid NOT NULL,
	"line_number" integer NOT NULL,
	"product_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"line_subtotal" numeric(12, 2) NOT NULL,
	"discount_amount" numeric(12, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "coupon_redemption_items_line_uq" UNIQUE("redemption_id","line_number"),
	CONSTRAINT "coupon_redemption_items_line_check" CHECK ("coupon_redemption_items"."line_number" >= 0),
	CONSTRAINT "coupon_redemption_items_quantity_check" CHECK ("coupon_redemption_items"."quantity" > 0),
	CONSTRAINT "coupon_redemption_items_amounts_check" CHECK ("coupon_redemption_items"."line_subtotal" >= 0 and "coupon_redemption_items"."discount_amount" >= 0 and "coupon_redemption_items"."discount_amount" <= "coupon_redemption_items"."line_subtotal")
);
--> statement-breakpoint
CREATE TABLE "coupon_redemptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"coupon_id" uuid NOT NULL,
	"customer_id" integer NOT NULL,
	"order_id" integer NOT NULL,
	"idempotency_key" text NOT NULL,
	"status" text DEFAULT 'RESERVED' NOT NULL,
	"coupon_code_snapshot" text NOT NULL,
	"discount_type_snapshot" text NOT NULL,
	"discount_amount" numeric(12, 2) DEFAULT '0' NOT NULL,
	"shipping_discount_amount" numeric(12, 2) DEFAULT '0' NOT NULL,
	"currency" text DEFAULT 'BDT' NOT NULL,
	"reserved_at" timestamp with time zone DEFAULT now() NOT NULL,
	"redeemed_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "coupon_redemptions_coupon_order_uq" UNIQUE("coupon_id","order_id"),
	CONSTRAINT "coupon_redemptions_idempotency_uq" UNIQUE("customer_id","idempotency_key"),
	CONSTRAINT "coupon_redemptions_status_check" CHECK ("coupon_redemptions"."status" in ('RESERVED', 'REDEEMED', 'RELEASED', 'EXPIRED')),
	CONSTRAINT "coupon_redemptions_type_check" CHECK ("coupon_redemptions"."discount_type_snapshot" in ('PERCENTAGE', 'FIXED_AMOUNT', 'FREE_SHIPPING')),
	CONSTRAINT "coupon_redemptions_amounts_check" CHECK ("coupon_redemptions"."discount_amount" >= 0 and "coupon_redemptions"."shipping_discount_amount" >= 0),
	CONSTRAINT "coupon_redemptions_currency_check" CHECK ("coupon_redemptions"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "coupon_redemptions_redeemed_check" CHECK (("coupon_redemptions"."status" = 'REDEEMED') = ("coupon_redemptions"."redeemed_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "coupons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"normalized_code" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"discount_type" text NOT NULL,
	"discount_value" numeric(12, 2) DEFAULT '0' NOT NULL,
	"currency" text DEFAULT 'BDT' NOT NULL,
	"minimum_order_amount" numeric(12, 2) DEFAULT '0' NOT NULL,
	"maximum_discount_amount" numeric(12, 2),
	"total_usage_limit" integer,
	"per_customer_usage_limit" integer,
	"starts_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"first_order_only" boolean DEFAULT false NOT NULL,
	"applicability_scope" text DEFAULT 'ALL_PRODUCTS' NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"is_stackable" boolean DEFAULT false NOT NULL,
	"created_by" integer,
	"updated_by" integer,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "coupons_normalized_code_uq" UNIQUE("normalized_code"),
	CONSTRAINT "coupons_normalized_code_check" CHECK ("coupons"."normalized_code" = upper(btrim("coupons"."code")) and "coupons"."normalized_code" ~ '^[A-Z0-9_-]{3,50}$'),
	CONSTRAINT "coupons_name_check" CHECK (btrim("coupons"."name") <> ''),
	CONSTRAINT "coupons_discount_type_check" CHECK ("coupons"."discount_type" in ('PERCENTAGE', 'FIXED_AMOUNT', 'FREE_SHIPPING')),
	CONSTRAINT "coupons_discount_value_check" CHECK (case "coupons"."discount_type" when 'PERCENTAGE' then "coupons"."discount_value" > 0 and "coupons"."discount_value" <= 100 when 'FIXED_AMOUNT' then "coupons"."discount_value" > 0 else "coupons"."discount_value" = 0 end),
	CONSTRAINT "coupons_maximum_discount_check" CHECK ("coupons"."maximum_discount_amount" is null or ("coupons"."maximum_discount_amount" > 0 and "coupons"."discount_type" = 'PERCENTAGE')),
	CONSTRAINT "coupons_minimum_order_check" CHECK ("coupons"."minimum_order_amount" >= 0),
	CONSTRAINT "coupons_total_limit_check" CHECK ("coupons"."total_usage_limit" > 0),
	CONSTRAINT "coupons_customer_limit_check" CHECK ("coupons"."per_customer_usage_limit" > 0 and "coupons"."per_customer_usage_limit" <= coalesce("coupons"."total_usage_limit", "coupons"."per_customer_usage_limit")),
	CONSTRAINT "coupons_dates_check" CHECK ("coupons"."expires_at" > "coupons"."starts_at"),
	CONSTRAINT "coupons_currency_check" CHECK ("coupons"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "coupons_scope_check" CHECK ("coupons"."applicability_scope" in ('ALL_PRODUCTS', 'SPECIFIC_PRODUCTS', 'SPECIFIC_CATEGORIES')),
	CONSTRAINT "coupons_status_check" CHECK ("coupons"."status" in ('DRAFT', 'ACTIVE', 'INACTIVE', 'ARCHIVED')),
	CONSTRAINT "coupons_stacking_check" CHECK (not "coupons"."is_stackable")
);
--> statement-breakpoint
ALTER TABLE "coupon_categories" ADD CONSTRAINT "coupon_categories_coupon_id_coupons_id_fk" FOREIGN KEY ("coupon_id") REFERENCES "public"."coupons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupon_categories" ADD CONSTRAINT "coupon_categories_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "catalog"."categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupon_customers" ADD CONSTRAINT "coupon_customers_coupon_id_coupons_id_fk" FOREIGN KEY ("coupon_id") REFERENCES "public"."coupons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupon_customers" ADD CONSTRAINT "coupon_customers_customer_id_customers_customer_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("customer_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupon_products" ADD CONSTRAINT "coupon_products_coupon_id_coupons_id_fk" FOREIGN KEY ("coupon_id") REFERENCES "public"."coupons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupon_products" ADD CONSTRAINT "coupon_products_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "catalog"."products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupon_redemption_items" ADD CONSTRAINT "coupon_redemption_items_redemption_id_coupon_redemptions_id_fk" FOREIGN KEY ("redemption_id") REFERENCES "public"."coupon_redemptions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupon_redemption_items" ADD CONSTRAINT "coupon_redemption_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "catalog"."products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupon_redemption_items" ADD CONSTRAINT "coupon_redemption_items_variant_id_product_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "catalog"."product_variants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_coupon_id_coupons_id_fk" FOREIGN KEY ("coupon_id") REFERENCES "public"."coupons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_customer_id_customers_customer_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("customer_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_order_id_orders_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("order_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_created_by_customers_customer_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."customers"("customer_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_updated_by_customers_customer_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."customers"("customer_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "coupon_categories_category_idx" ON "coupon_categories" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "coupon_customers_customer_idx" ON "coupon_customers" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "coupon_products_product_idx" ON "coupon_products" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "coupon_redemption_items_product_idx" ON "coupon_redemption_items" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "coupon_redemption_items_variant_idx" ON "coupon_redemption_items" USING btree ("variant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "coupon_redemptions_active_order_uq" ON "coupon_redemptions" USING btree ("order_id") WHERE "coupon_redemptions"."status" in ('RESERVED', 'REDEEMED');--> statement-breakpoint
CREATE INDEX "coupon_redemptions_coupon_idx" ON "coupon_redemptions" USING btree ("coupon_id","status");--> statement-breakpoint
CREATE INDEX "coupon_redemptions_coupon_customer_idx" ON "coupon_redemptions" USING btree ("coupon_id","customer_id","status");--> statement-breakpoint
CREATE INDEX "coupon_redemptions_order_idx" ON "coupon_redemptions" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "coupon_redemptions_expiry_idx" ON "coupon_redemptions" USING btree ("expires_at") WHERE "coupon_redemptions"."status" = 'RESERVED';--> statement-breakpoint
CREATE INDEX "coupons_status_created_idx" ON "coupons" USING btree ("status","created_at") WHERE "coupons"."deleted_at" is null;