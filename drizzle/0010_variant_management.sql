ALTER TABLE "catalog"."product_variant_attributes" RENAME TO "product_variant_axes";--> statement-breakpoint
ALTER TABLE "catalog"."product_variant_axes" RENAME CONSTRAINT "product_variant_attributes_pk" TO "product_variant_axes_pk";--> statement-breakpoint
ALTER TABLE "catalog"."product_variant_axes" RENAME CONSTRAINT "product_variant_attributes_scope_check" TO "product_variant_axes_scope_check";--> statement-breakpoint
ALTER TABLE "catalog"."product_variant_axes" RENAME CONSTRAINT "product_variant_attributes_attribute_fk" TO "product_variant_axes_attribute_fk";--> statement-breakpoint
ALTER TABLE "catalog"."product_variant_axes" RENAME CONSTRAINT "product_variant_attributes_product_id_products_id_fk" TO "product_variant_axes_product_id_products_id_fk";--> statement-breakpoint
ALTER TABLE "catalog"."variant_option_values" RENAME TO "variant_attribute_values";--> statement-breakpoint
ALTER TABLE "catalog"."variant_attribute_values" RENAME CONSTRAINT "variant_option_values_pk" TO "variant_attribute_values_pk";--> statement-breakpoint
ALTER TABLE "catalog"."variant_attribute_values" RENAME CONSTRAINT "variant_option_values_variant_fk" TO "variant_attribute_values_variant_fk";--> statement-breakpoint
ALTER TABLE "catalog"."variant_attribute_values" RENAME CONSTRAINT "variant_option_values_axis_fk" TO "variant_attribute_values_axis_fk";--> statement-breakpoint
ALTER TABLE "catalog"."variant_attribute_values" RENAME CONSTRAINT "variant_option_values_option_fk" TO "variant_attribute_values_option_fk";--> statement-breakpoint
ALTER INDEX "catalog"."variant_option_values_option_idx" RENAME TO "variant_attribute_values_option_idx";--> statement-breakpoint
ALTER TABLE "catalog"."product_variants" RENAME COLUMN "option_signature" TO "combination_key";--> statement-breakpoint
ALTER TABLE "catalog"."product_media" ADD COLUMN "code" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog"."product_variants" ADD COLUMN "status" text DEFAULT 'ACTIVE' NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog"."product_variants" ADD COLUMN "length_mm" integer;--> statement-breakpoint
ALTER TABLE "catalog"."product_variants" ADD COLUMN "width_mm" integer;--> statement-breakpoint
ALTER TABLE "catalog"."product_variants" ADD COLUMN "height_mm" integer;--> statement-breakpoint
CREATE UNIQUE INDEX "product_variants_barcode_uq" ON "catalog"."product_variants" USING btree ("barcode") WHERE "catalog"."product_variants"."barcode" is not null and "catalog"."product_variants"."deleted_at" is null;--> statement-breakpoint
ALTER TABLE "catalog"."product_variants" DROP COLUMN "active";--> statement-breakpoint
ALTER TABLE "catalog"."product_media" ADD CONSTRAINT "product_media_code_uq" UNIQUE("code");--> statement-breakpoint
ALTER TABLE "catalog"."product_variants" ADD CONSTRAINT "product_variants_status_check" CHECK ("catalog"."product_variants"."status" in ('ACTIVE', 'INACTIVE'));--> statement-breakpoint
ALTER TABLE "catalog"."product_variants" ADD CONSTRAINT "product_variants_dimensions_check" CHECK ("catalog"."product_variants"."length_mm" > 0 and "catalog"."product_variants"."width_mm" > 0 and "catalog"."product_variants"."height_mm" > 0);
