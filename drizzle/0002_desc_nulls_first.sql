DROP INDEX "shopping_cart_items_type_updated_idx";--> statement-breakpoint
DROP INDEX "discount_usage_discount_created_idx";--> statement-breakpoint
DROP INDEX "queued_emails_created_idx";--> statement-breakpoint
DROP INDEX "orders_customer_created_idx";--> statement-breakpoint
DROP INDEX "orders_created_idx";--> statement-breakpoint
DROP INDEX "orders_status_created_idx";--> statement-breakpoint
DROP INDEX "activity_log_customer_idx";--> statement-breakpoint
DROP INDEX "mobile_devices_updated_idx";--> statement-breakpoint
DROP INDEX "mobile_devices_type_updated_idx";--> statement-breakpoint
CREATE INDEX "shopping_cart_items_type_updated_idx" ON "shopping_cart_items" USING btree ("shopping_cart_type","updated_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "discount_usage_discount_created_idx" ON "discount_usage_history" USING btree ("discount_id","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "queued_emails_created_idx" ON "queued_emails" USING btree ("created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "orders_customer_created_idx" ON "orders" USING btree ("customer_id","created_at" DESC NULLS FIRST,"order_id" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "orders_created_idx" ON "orders" USING btree ("created_at" DESC NULLS FIRST,"order_id" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "orders_status_created_idx" ON "orders" USING btree ("order_status","created_at" DESC NULLS FIRST,"order_id" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "activity_log_customer_idx" ON "activity_log" USING btree ("customer_id","activity_log_id" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "mobile_devices_updated_idx" ON "mobile_devices" USING btree ("updated_at" DESC NULLS FIRST,"mobile_device_id" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "mobile_devices_type_updated_idx" ON "mobile_devices" USING btree ("device_type","updated_at" DESC NULLS FIRST,"mobile_device_id" DESC NULLS FIRST);