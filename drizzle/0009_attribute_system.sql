ALTER TABLE "catalog"."attributes" RENAME TO "attribute_definitions";--> statement-breakpoint
ALTER TABLE "catalog"."attribute_definitions" RENAME CONSTRAINT "attributes_pkey" TO "attribute_definitions_pkey";--> statement-breakpoint
ALTER TABLE "catalog"."attribute_definitions" RENAME CONSTRAINT "attributes_code_uq" TO "attribute_definitions_code_uq";--> statement-breakpoint
ALTER TABLE "catalog"."attribute_definitions" RENAME CONSTRAINT "attributes_key_uq" TO "attribute_definitions_key_uq";--> statement-breakpoint
ALTER TABLE "catalog"."attribute_definitions" RENAME CONSTRAINT "attributes_id_type_uq" TO "attribute_definitions_id_type_uq";--> statement-breakpoint
ALTER TABLE "catalog"."attribute_definitions" RENAME CONSTRAINT "attributes_key_check" TO "attribute_definitions_key_check";--> statement-breakpoint
ALTER TABLE "catalog"."attribute_definitions" DROP CONSTRAINT "attributes_input_type_check";--> statement-breakpoint
ALTER TABLE "catalog"."attribute_definitions" ADD COLUMN "scope" text NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog"."attribute_definitions" ADD CONSTRAINT "attribute_definitions_id_scope_uq" UNIQUE("id","scope");--> statement-breakpoint
ALTER TABLE "catalog"."attribute_definitions" ADD CONSTRAINT "attribute_definitions_id_type_scope_uq" UNIQUE("id","input_type","scope");--> statement-breakpoint
ALTER TABLE "catalog"."attribute_definitions" ADD CONSTRAINT "attribute_definitions_input_type_check" CHECK ("catalog"."attribute_definitions"."input_type" in ('TEXT', 'NUMBER', 'BOOLEAN', 'SELECT', 'MULTI_SELECT'));--> statement-breakpoint
ALTER TABLE "catalog"."attribute_definitions" ADD CONSTRAINT "attribute_definitions_scope_check" CHECK ("catalog"."attribute_definitions"."scope" in ('PRODUCT_SPECIFICATION', 'VARIANT_OPTION'));--> statement-breakpoint
ALTER TABLE "catalog"."attribute_definitions" ADD CONSTRAINT "attribute_definitions_variant_type_check" CHECK ("catalog"."attribute_definitions"."scope" <> 'VARIANT_OPTION' or "catalog"."attribute_definitions"."input_type" = 'SELECT');--> statement-breakpoint
ALTER TABLE "catalog"."attribute_options" DROP CONSTRAINT "attribute_options_type_check";--> statement-breakpoint
ALTER TABLE "catalog"."category_attributes" DROP CONSTRAINT "category_attributes_usage_check";--> statement-breakpoint
ALTER TABLE "catalog"."product_attribute_values" DROP CONSTRAINT "product_attribute_values_value_check";--> statement-breakpoint
ALTER TABLE "catalog"."attribute_options" DROP CONSTRAINT "attribute_options_attribute_fk";
--> statement-breakpoint
ALTER TABLE "catalog"."category_attributes" DROP CONSTRAINT "category_attributes_attribute_id_attributes_id_fk";
--> statement-breakpoint
ALTER TABLE "catalog"."product_attribute_values" DROP CONSTRAINT "product_attribute_values_attribute_fk";
--> statement-breakpoint
ALTER TABLE "catalog"."product_variant_attributes" DROP CONSTRAINT "product_variant_attributes_attribute_id_attributes_id_fk";
--> statement-breakpoint
ALTER TABLE "catalog"."attribute_options" ALTER COLUMN "input_type" SET DEFAULT 'SELECT';--> statement-breakpoint
ALTER TABLE "catalog"."product_attribute_values" ADD COLUMN "scope" text DEFAULT 'PRODUCT_SPECIFICATION' NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog"."product_variant_attributes" ADD COLUMN "scope" text DEFAULT 'VARIANT_OPTION' NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog"."attribute_options" ADD CONSTRAINT "attribute_options_attribute_fk" FOREIGN KEY ("attribute_id","input_type") REFERENCES "catalog"."attribute_definitions"("id","input_type") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."category_attributes" ADD CONSTRAINT "category_attributes_attribute_id_attribute_definitions_id_fk" FOREIGN KEY ("attribute_id") REFERENCES "catalog"."attribute_definitions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."product_attribute_values" ADD CONSTRAINT "product_attribute_values_attribute_fk" FOREIGN KEY ("attribute_id","input_type","scope") REFERENCES "catalog"."attribute_definitions"("id","input_type","scope") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."product_variant_attributes" ADD CONSTRAINT "product_variant_attributes_attribute_fk" FOREIGN KEY ("attribute_id","scope") REFERENCES "catalog"."attribute_definitions"("id","scope") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "product_attribute_values_single_uq" ON "catalog"."product_attribute_values" USING btree ("product_id","attribute_id") WHERE "catalog"."product_attribute_values"."input_type" <> 'MULTI_SELECT';--> statement-breakpoint
ALTER TABLE "catalog"."category_attributes" DROP COLUMN "usage";--> statement-breakpoint
ALTER TABLE "catalog"."attribute_options" ADD CONSTRAINT "attribute_options_type_check" CHECK ("catalog"."attribute_options"."input_type" in ('SELECT', 'MULTI_SELECT'));--> statement-breakpoint
ALTER TABLE "catalog"."product_attribute_values" ADD CONSTRAINT "product_attribute_values_text_check" CHECK (btrim("catalog"."product_attribute_values"."value_text") <> '');--> statement-breakpoint
ALTER TABLE "catalog"."product_attribute_values" ADD CONSTRAINT "product_attribute_values_scope_check" CHECK ("catalog"."product_attribute_values"."scope" = 'PRODUCT_SPECIFICATION');--> statement-breakpoint
ALTER TABLE "catalog"."product_attribute_values" ADD CONSTRAINT "product_attribute_values_value_check" CHECK (num_nonnulls("catalog"."product_attribute_values"."option_id", "catalog"."product_attribute_values"."value_text", "catalog"."product_attribute_values"."value_number", "catalog"."product_attribute_values"."value_boolean") = 1 and case when "catalog"."product_attribute_values"."input_type" in ('SELECT', 'MULTI_SELECT') then "catalog"."product_attribute_values"."option_id" is not null when "catalog"."product_attribute_values"."input_type" = 'TEXT' then "catalog"."product_attribute_values"."value_text" is not null when "catalog"."product_attribute_values"."input_type" = 'NUMBER' then "catalog"."product_attribute_values"."value_number" is not null when "catalog"."product_attribute_values"."input_type" = 'BOOLEAN' then "catalog"."product_attribute_values"."value_boolean" is not null else false end);--> statement-breakpoint
ALTER TABLE "catalog"."product_variant_attributes" ADD CONSTRAINT "product_variant_attributes_scope_check" CHECK ("catalog"."product_variant_attributes"."scope" = 'VARIANT_OPTION');