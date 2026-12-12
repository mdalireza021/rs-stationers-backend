DROP TABLE "discount_usage_history";--> statement-breakpoint
DROP TABLE "discounts";--> statement-breakpoint
ALTER TABLE "cart_states" DROP COLUMN "coupon_codes";--> statement-breakpoint
DELETE FROM "counters" WHERE "name" = 'discountId';
