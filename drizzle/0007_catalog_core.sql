ALTER TABLE "catalog"."product_images" RENAME TO "product_media";--> statement-breakpoint
ALTER TABLE "catalog"."brands" ADD COLUMN "status" text DEFAULT 'ACTIVE' NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog"."products" RENAME COLUMN "full_description" TO "description";--> statement-breakpoint
ALTER TABLE "catalog"."products" DROP CONSTRAINT "products_status_check";--> statement-breakpoint
ALTER TABLE "catalog"."product_media" DROP CONSTRAINT "product_images_product_id_products_id_fk";
--> statement-breakpoint
ALTER TABLE "catalog"."product_media" DROP CONSTRAINT "product_images_variant_fk";
--> statement-breakpoint
DROP INDEX "catalog"."product_images_product_idx";--> statement-breakpoint
DROP INDEX "catalog"."product_images_variant_idx";--> statement-breakpoint
ALTER TABLE "catalog"."products" ALTER COLUMN "status" SET DEFAULT 'DRAFT';--> statement-breakpoint
ALTER TABLE "catalog"."categories" ADD COLUMN "status" text DEFAULT 'ACTIVE' NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog"."product_media" ADD COLUMN "is_primary" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog"."products" ADD COLUMN "product_type" text DEFAULT 'SIMPLE' NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog"."products" ADD COLUMN "published_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "catalog"."product_media" ADD CONSTRAINT "product_media_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "catalog"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."product_media" ADD CONSTRAINT "product_media_variant_fk" FOREIGN KEY ("variant_id","product_id") REFERENCES "catalog"."product_variants"("id","product_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_media_product_idx" ON "catalog"."product_media" USING btree ("product_id","display_order");--> statement-breakpoint
CREATE INDEX "product_media_variant_idx" ON "catalog"."product_media" USING btree ("variant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "product_media_primary_uq" ON "catalog"."product_media" USING btree ("product_id") WHERE "catalog"."product_media"."is_primary" and "catalog"."product_media"."variant_id" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "product_media_variant_primary_uq" ON "catalog"."product_media" USING btree ("variant_id") WHERE "catalog"."product_media"."is_primary";--> statement-breakpoint
ALTER TABLE "catalog"."brands" DROP COLUMN "published";--> statement-breakpoint
ALTER TABLE "catalog"."categories" DROP COLUMN "published";--> statement-breakpoint
ALTER TABLE "catalog"."brands" ADD CONSTRAINT "brands_status_check" CHECK ("catalog"."brands"."status" in ('ACTIVE', 'INACTIVE'));--> statement-breakpoint
ALTER TABLE "catalog"."categories" ADD CONSTRAINT "categories_status_check" CHECK ("catalog"."categories"."status" in ('ACTIVE', 'INACTIVE'));--> statement-breakpoint
ALTER TABLE "catalog"."products" ADD CONSTRAINT "products_type_check" CHECK ("catalog"."products"."product_type" in ('SIMPLE', 'VARIABLE'));--> statement-breakpoint
ALTER TABLE "catalog"."products" ADD CONSTRAINT "products_published_at_check" CHECK ("catalog"."products"."status" <> 'ACTIVE' or "catalog"."products"."published_at" is not null);--> statement-breakpoint
ALTER TABLE "catalog"."products" ADD CONSTRAINT "products_status_check" CHECK ("catalog"."products"."status" in ('DRAFT', 'ACTIVE', 'ARCHIVED'));