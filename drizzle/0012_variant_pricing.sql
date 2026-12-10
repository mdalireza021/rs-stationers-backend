ALTER TABLE "catalog"."variant_prices" DROP CONSTRAINT "variant_prices_price_check";--> statement-breakpoint
ALTER TABLE "catalog"."variant_prices" DROP CONSTRAINT "variant_prices_compare_at_check";--> statement-breakpoint
DROP INDEX "catalog"."variant_prices_price_idx";--> statement-breakpoint
ALTER TABLE "catalog"."variant_prices" RENAME COLUMN "price" TO "regular_price";--> statement-breakpoint
ALTER TABLE "catalog"."variant_prices" ADD COLUMN "sale_price" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "catalog"."variant_prices" ADD COLUMN "cost_price" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "catalog"."variant_prices" ADD COLUMN "currency" text DEFAULT 'BDT' NOT NULL;--> statement-breakpoint
ALTER TABLE "catalog"."variant_prices" ADD COLUMN "sale_start_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "catalog"."variant_prices" ADD COLUMN "sale_end_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "variant_prices_regular_price_idx" ON "catalog"."variant_prices" USING btree ("regular_price");--> statement-breakpoint
ALTER TABLE "catalog"."variant_prices" DROP COLUMN "compare_at_price";--> statement-breakpoint
ALTER TABLE "catalog"."variant_prices" ADD CONSTRAINT "variant_prices_regular_check" CHECK ("catalog"."variant_prices"."regular_price" >= 0);--> statement-breakpoint
ALTER TABLE "catalog"."variant_prices" ADD CONSTRAINT "variant_prices_sale_check" CHECK ("catalog"."variant_prices"."sale_price" >= 0);--> statement-breakpoint
ALTER TABLE "catalog"."variant_prices" ADD CONSTRAINT "variant_prices_sale_regular_check" CHECK ("catalog"."variant_prices"."sale_price" <= "catalog"."variant_prices"."regular_price");--> statement-breakpoint
ALTER TABLE "catalog"."variant_prices" ADD CONSTRAINT "variant_prices_cost_check" CHECK ("catalog"."variant_prices"."cost_price" >= 0);--> statement-breakpoint
ALTER TABLE "catalog"."variant_prices" ADD CONSTRAINT "variant_prices_currency_check" CHECK ("catalog"."variant_prices"."currency" ~ '^[A-Z]{3}$');--> statement-breakpoint
ALTER TABLE "catalog"."variant_prices" ADD CONSTRAINT "variant_prices_sale_window_check" CHECK ("catalog"."variant_prices"."sale_end_at" > "catalog"."variant_prices"."sale_start_at");--> statement-breakpoint
ALTER TABLE "catalog"."variant_prices" ADD CONSTRAINT "variant_prices_sale_dates_check" CHECK ("catalog"."variant_prices"."sale_price" is not null or ("catalog"."variant_prices"."sale_start_at" is null and "catalog"."variant_prices"."sale_end_at" is null));