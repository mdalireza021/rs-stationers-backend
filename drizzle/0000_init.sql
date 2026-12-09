CREATE TABLE "cart_states" (
	"id" serial PRIMARY KEY NOT NULL,
	"owner_key" text NOT NULL,
	"customer_id" integer,
	"device_id" text,
	"coupon_codes" text[] DEFAULT '{}' NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shopping_cart_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"owner" text NOT NULL,
	"shopping_cart_type" text DEFAULT 'ShoppingCart' NOT NULL,
	"customer_id" integer,
	"device_id" text,
	"product_id" integer NOT NULL,
	"attributes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"attributes_key" text DEFAULT '' NOT NULL,
	"quantity" integer NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "categories" (
	"category_id" integer PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"se_name" text NOT NULL,
	"description" text,
	"parent_category_id" integer,
	"picture_url" text,
	"published" boolean DEFAULT true NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"show_on_homepage" boolean DEFAULT false NOT NULL,
	"include_in_top_menu" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "manufacturers" (
	"manufacturer_id" integer PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"se_name" text NOT NULL,
	"description" text,
	"picture_url" text,
	"published" boolean DEFAULT true NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "product_combinations" (
	"id" serial PRIMARY KEY NOT NULL,
	"product_id" integer NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"attributes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"attributes_key" text DEFAULT '' NOT NULL,
	"sku" text,
	"stock_quantity" integer DEFAULT 0 NOT NULL,
	"overridden_price" numeric(12, 2),
	"overridden_old_price" numeric(12, 2),
	"picture_id" integer
);
--> statement-breakpoint
CREATE TABLE "products" (
	"product_id" integer PRIMARY KEY NOT NULL,
	"se_name" text NOT NULL,
	"published" boolean DEFAULT true NOT NULL,
	"deleted" boolean DEFAULT false NOT NULL,
	"name" text NOT NULL,
	"short_description" text,
	"full_description" text,
	"sku" text,
	"price" numeric(12, 2) NOT NULL,
	"old_price" numeric(12, 2),
	"stock_quantity" integer DEFAULT 0 NOT NULL,
	"order_minimum_quantity" integer DEFAULT 1 NOT NULL,
	"order_maximum_quantity" integer DEFAULT 10000 NOT NULL,
	"disable_buy_button" boolean DEFAULT false NOT NULL,
	"is_free_shipping" boolean DEFAULT false NOT NULL,
	"delivery_date" text,
	"pictures" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"manufacturer_ids" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"category_ids" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"show_on_homepage" boolean DEFAULT false NOT NULL,
	"mark_as_new" boolean DEFAULT false NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"specifications" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"attributes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"search_vector" "tsvector",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "home_sliders" (
	"slider_id" integer PRIMARY KEY NOT NULL,
	"picture_url" text NOT NULL,
	"mobile_picture_url" text,
	"title" text,
	"link_type" text DEFAULT 'None' NOT NULL,
	"entity_id" integer,
	"url" text,
	"display_order" integer DEFAULT 0 NOT NULL,
	"published" boolean DEFAULT true NOT NULL,
	"start_date" timestamp with time zone,
	"end_date" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "topics" (
	"topic_id" integer PRIMARY KEY NOT NULL,
	"system_name" text NOT NULL,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"se_name" text NOT NULL,
	"published" boolean DEFAULT true NOT NULL,
	"include_in_footer" boolean DEFAULT false NOT NULL,
	"include_in_top_menu" boolean DEFAULT false NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"meta_title" text,
	"meta_description" text,
	"meta_keywords" text,
	"system" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "counters" (
	"name" text PRIMARY KEY NOT NULL,
	"seq" double precision DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"customer_id" integer PRIMARY KEY NOT NULL,
	"email" text,
	"gender" text,
	"first_name" text,
	"last_name" text,
	"date_of_birth" text,
	"street_address" text,
	"zip_postal_code" text,
	"area" text,
	"district_id" integer,
	"city_id" integer,
	"phone" text,
	"newsletter" boolean,
	"password_hash" text,
	"failed_login_attempts" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"roles" text[] DEFAULT '{Registered}'::text[] NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"password_changed_at" timestamp with time zone,
	"token_version" integer DEFAULT 0 NOT NULL,
	"password_recovery_token_hash" text,
	"password_recovery_expires_at" timestamp with time zone,
	"password_recovery_requested_at" timestamp with time zone,
	"addresses" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"last_address_id" integer DEFAULT 0 NOT NULL,
	"default_address_id" integer,
	"deleted" boolean DEFAULT false NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_email" text,
	"deleted_phone" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cities" (
	"city_id" integer PRIMARY KEY NOT NULL,
	"district_id" integer NOT NULL,
	"name" text NOT NULL,
	"published" boolean DEFAULT true NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "districts" (
	"district_id" integer PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"published" boolean DEFAULT true NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "discount_usage_history" (
	"id" serial PRIMARY KEY NOT NULL,
	"discount_id" integer NOT NULL,
	"order_id" integer NOT NULL,
	"custom_order_number" text NOT NULL,
	"customer_id" integer,
	"amount" numeric(12, 2) NOT NULL,
	"counted" boolean,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "discounts" (
	"discount_id" integer PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"discount_type" text NOT NULL,
	"use_percentage" boolean DEFAULT false NOT NULL,
	"discount_percentage" numeric(5, 2) DEFAULT 0 NOT NULL,
	"discount_amount" numeric(12, 2) DEFAULT 0 NOT NULL,
	"maximum_discount_amount" numeric(12, 2),
	"start_date" timestamp with time zone,
	"end_date" timestamp with time zone,
	"requires_coupon_code" boolean DEFAULT false NOT NULL,
	"coupon_code" text,
	"discount_limitation" text DEFAULT 'Unlimited' NOT NULL,
	"limitation_times" integer DEFAULT 1 NOT NULL,
	"usage_count" integer DEFAULT 0 NOT NULL,
	"is_cumulative" boolean DEFAULT false NOT NULL,
	"product_ids" integer[] DEFAULT '{}' NOT NULL,
	"category_ids" integer[] DEFAULT '{}' NOT NULL,
	"manufacturer_ids" integer[] DEFAULT '{}' NOT NULL,
	"minimum_sub_total" numeric(12, 2),
	"customer_roles" text[] DEFAULT '{}' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "message_templates" (
	"name" text PRIMARY KEY NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "queued_emails" (
	"queued_email_id" integer PRIMARY KEY NOT NULL,
	"template" text NOT NULL,
	"to" text NOT NULL,
	"to_name" text,
	"subject" text NOT NULL,
	"html" text NOT NULL,
	"text" text NOT NULL,
	"order_id" integer,
	"customer_id" integer,
	"sent_tries" integer DEFAULT 0 NOT NULL,
	"sent_at" timestamp with time zone,
	"next_attempt_at" timestamp with time zone NOT NULL,
	"locked_until" timestamp with time zone,
	"claim_id" text,
	"last_error" text,
	"redacted" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"order_id" integer PRIMARY KEY NOT NULL,
	"custom_order_number" text NOT NULL,
	"customer_id" integer,
	"customer_email" text,
	"owner_key" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"request_hash" text,
	"order_status" text NOT NULL,
	"payment_status" text NOT NULL,
	"shipping_status" text NOT NULL,
	"payment_method_system_name" text NOT NULL,
	"payment_method_name" text NOT NULL,
	"shipping_method_id" integer NOT NULL,
	"shipping_method_name" text NOT NULL,
	"shipping_address" jsonb NOT NULL,
	"billing_address" jsonb NOT NULL,
	"items" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"order_subtotal" numeric(12, 2) NOT NULL,
	"order_sub_total_discount" numeric(12, 2) DEFAULT 0 NOT NULL,
	"order_shipping" numeric(12, 2) NOT NULL,
	"payment_method_additional_fee" numeric(12, 2) NOT NULL,
	"order_discount" numeric(12, 2) NOT NULL,
	"order_total" numeric(12, 2) NOT NULL,
	"discounts" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"customer_note" text,
	"notes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"confirmed_at" timestamp with time zone,
	"processing_at" timestamp with time zone,
	"paid_at" timestamp with time zone,
	"shipped_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"returned_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shipping_methods" (
	"shipping_method_id" integer PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"display_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shipping_rates" (
	"shipping_rate_id" integer PRIMARY KEY NOT NULL,
	"shipping_method_id" integer NOT NULL,
	"district_id" integer,
	"city_id" integer,
	"rate" numeric(12, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shipping_rates_scope_uq" UNIQUE NULLS NOT DISTINCT("shipping_method_id","district_id","city_id")
);
--> statement-breakpoint
CREATE TABLE "activity_log" (
	"activity_log_id" integer PRIMARY KEY NOT NULL,
	"customer_id" integer NOT NULL,
	"permission" text NOT NULL,
	"summary" text,
	"method" text NOT NULL,
	"route" text NOT NULL,
	"params" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"query" jsonb,
	"ip_address" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "firebase_service_account" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"client_email" text NOT NULL,
	"private_key_id" text NOT NULL,
	"iv" text NOT NULL,
	"auth_tag" text NOT NULL,
	"ciphertext" text NOT NULL,
	"uploaded_by_customer_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mobile_devices" (
	"mobile_device_id" integer PRIMARY KEY NOT NULL,
	"device_id" text NOT NULL,
	"subscription_id" text NOT NULL,
	"device_type" smallint NOT NULL,
	"customer_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"hits" integer NOT NULL,
	"window_ends_at" timestamp with time zone NOT NULL,
	"blocked_until" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "revoked_tokens" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" text PRIMARY KEY NOT NULL,
	"values" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "product_combinations" ADD CONSTRAINT "product_combinations_product_id_products_product_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("product_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cart_states_owner_key_uq" ON "cart_states" USING btree ("owner_key");--> statement-breakpoint
CREATE INDEX "cart_states_expires_idx" ON "cart_states" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "shopping_cart_items_line_uq" ON "shopping_cart_items" USING btree ("owner","shopping_cart_type","product_id","attributes_key");--> statement-breakpoint
CREATE INDEX "shopping_cart_items_type_updated_idx" ON "shopping_cart_items" USING btree ("shopping_cart_type","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "shopping_cart_items_expires_idx" ON "shopping_cart_items" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "categories_se_name_uq" ON "categories" USING btree ("se_name");--> statement-breakpoint
CREATE UNIQUE INDEX "manufacturers_se_name_uq" ON "manufacturers" USING btree ("se_name");--> statement-breakpoint
CREATE INDEX "product_combinations_product_idx" ON "product_combinations" USING btree ("product_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "product_combinations_key_uq" ON "product_combinations" USING btree ("product_id","attributes_key");--> statement-breakpoint
CREATE UNIQUE INDEX "products_se_name_uq" ON "products" USING btree ("se_name");--> statement-breakpoint
CREATE INDEX "products_search_idx" ON "products" USING gin ("search_vector");--> statement-breakpoint
CREATE INDEX "products_category_ids_idx" ON "products" USING gin ("category_ids");--> statement-breakpoint
CREATE INDEX "products_manufacturer_ids_idx" ON "products" USING gin ("manufacturer_ids");--> statement-breakpoint
CREATE INDEX "products_price_idx" ON "products" USING btree ("price");--> statement-breakpoint
CREATE INDEX "products_show_on_homepage_idx" ON "products" USING btree ("show_on_homepage");--> statement-breakpoint
CREATE INDEX "home_sliders_published_order_idx" ON "home_sliders" USING btree ("published","display_order","slider_id");--> statement-breakpoint
CREATE UNIQUE INDEX "topics_se_name_uq" ON "topics" USING btree ("se_name");--> statement-breakpoint
CREATE UNIQUE INDEX "topics_system_name_uq" ON "topics" USING btree (lower("system_name"));--> statement-breakpoint
CREATE UNIQUE INDEX "customers_email_uq" ON "customers" USING btree ("email") WHERE "customers"."email" > '';--> statement-breakpoint
CREATE UNIQUE INDEX "customers_phone_uq" ON "customers" USING btree ("phone") WHERE "customers"."phone" > '';--> statement-breakpoint
CREATE UNIQUE INDEX "customers_recovery_token_uq" ON "customers" USING btree ("password_recovery_token_hash") WHERE "customers"."password_recovery_token_hash" is not null;--> statement-breakpoint
CREATE INDEX "cities_district_order_idx" ON "cities" USING btree ("district_id","display_order","name");--> statement-breakpoint
CREATE UNIQUE INDEX "cities_district_name_uq" ON "cities" USING btree ("district_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "districts_name_uq" ON "districts" USING btree (lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "discount_usage_discount_order_uq" ON "discount_usage_history" USING btree ("discount_id","order_id");--> statement-breakpoint
CREATE INDEX "discount_usage_discount_customer_idx" ON "discount_usage_history" USING btree ("discount_id","customer_id");--> statement-breakpoint
CREATE INDEX "discount_usage_order_idx" ON "discount_usage_history" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "discount_usage_discount_created_idx" ON "discount_usage_history" USING btree ("discount_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "discounts_coupon_code_uq" ON "discounts" USING btree ("coupon_code") WHERE "discounts"."coupon_code" is not null;--> statement-breakpoint
CREATE INDEX "discounts_active_type_idx" ON "discounts" USING btree ("active","discount_type");--> statement-breakpoint
CREATE INDEX "queued_emails_due_idx" ON "queued_emails" USING btree ("sent_at","next_attempt_at");--> statement-breakpoint
CREATE INDEX "queued_emails_created_idx" ON "queued_emails" USING btree ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "queued_emails_order_idx" ON "queued_emails" USING btree ("order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_custom_order_number_uq" ON "orders" USING btree ("custom_order_number");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_owner_idempotency_uq" ON "orders" USING btree ("owner_key","idempotency_key");--> statement-breakpoint
CREATE INDEX "orders_customer_created_idx" ON "orders" USING btree ("customer_id","created_at" DESC NULLS LAST,"order_id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "orders_created_idx" ON "orders" USING btree ("created_at" DESC NULLS LAST,"order_id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "orders_status_created_idx" ON "orders" USING btree ("order_status","created_at" DESC NULLS LAST,"order_id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "activity_log_customer_idx" ON "activity_log" USING btree ("customer_id","activity_log_id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "activity_log_created_idx" ON "activity_log" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "mobile_devices_device_uq" ON "mobile_devices" USING btree ("device_id");--> statement-breakpoint
CREATE UNIQUE INDEX "mobile_devices_subscription_uq" ON "mobile_devices" USING btree ("subscription_id");--> statement-breakpoint
CREATE INDEX "mobile_devices_customer_idx" ON "mobile_devices" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "mobile_devices_updated_idx" ON "mobile_devices" USING btree ("updated_at" DESC NULLS LAST,"mobile_device_id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "mobile_devices_type_updated_idx" ON "mobile_devices" USING btree ("device_type","updated_at" DESC NULLS LAST,"mobile_device_id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "rate_limits_expires_idx" ON "rate_limits" USING btree ("expires_at");