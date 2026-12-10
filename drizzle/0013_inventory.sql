DROP TABLE "catalog"."inventory";--> statement-breakpoint
DROP TABLE "catalog"."inventory_movements";--> statement-breakpoint
CREATE TABLE "catalog"."inventory_levels" (
	"variant_id" uuid NOT NULL,
	"location_id" uuid NOT NULL,
	"on_hand_qty" integer DEFAULT 0 NOT NULL,
	"reserved_qty" integer DEFAULT 0 NOT NULL,
	"safety_stock_qty" integer DEFAULT 0 NOT NULL,
	"available_qty" integer GENERATED ALWAYS AS (on_hand_qty - reserved_qty - safety_stock_qty) STORED,
	"low_stock_threshold" integer,
	"allow_backorder" boolean DEFAULT false NOT NULL,
	"backorder_limit" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_levels_pk" PRIMARY KEY("variant_id","location_id"),
	CONSTRAINT "inventory_levels_on_hand_check" CHECK ("catalog"."inventory_levels"."on_hand_qty" >= 0),
	CONSTRAINT "inventory_levels_reserved_check" CHECK ("catalog"."inventory_levels"."reserved_qty" >= 0),
	CONSTRAINT "inventory_levels_safety_check" CHECK ("catalog"."inventory_levels"."safety_stock_qty" >= 0),
	CONSTRAINT "inventory_levels_threshold_check" CHECK ("catalog"."inventory_levels"."low_stock_threshold" >= 0),
	CONSTRAINT "inventory_levels_backorder_check" CHECK ("catalog"."inventory_levels"."backorder_limit" >= 0)
);
--> statement-breakpoint
CREATE TABLE "catalog"."inventory_locations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_locations_key_uq" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "catalog"."inventory_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sequence" bigint GENERATED ALWAYS AS IDENTITY (sequence name "catalog"."inventory_movements_sequence_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"variant_id" uuid NOT NULL,
	"location_id" uuid NOT NULL,
	"type" text NOT NULL,
	"on_hand_delta" integer DEFAULT 0 NOT NULL,
	"reserved_delta" integer DEFAULT 0 NOT NULL,
	"safety_stock_delta" integer DEFAULT 0 NOT NULL,
	"on_hand_after" integer NOT NULL,
	"reserved_after" integer NOT NULL,
	"safety_stock_after" integer NOT NULL,
	"reservation_id" uuid,
	"actor_customer_id" integer,
	"note" text,
	"request_key" text,
	"request_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_movements_type_check" CHECK ("catalog"."inventory_movements"."type" in ('RECEIPT', 'RETURN', 'ADJUSTMENT', 'COUNT', 'SAFETY_STOCK', 'RESERVE', 'RELEASE', 'EXPIRE', 'FULFILL'))
);
--> statement-breakpoint
CREATE TABLE "catalog"."stock_reservation_items" (
	"reservation_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"location_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	CONSTRAINT "stock_reservation_items_pk" PRIMARY KEY("reservation_id","variant_id","location_id"),
	CONSTRAINT "stock_reservation_items_quantity_check" CHECK ("catalog"."stock_reservation_items"."quantity" > 0)
);
--> statement-breakpoint
CREATE TABLE "catalog"."stock_reservations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" integer NOT NULL,
	"reference" text NOT NULL,
	"request_hash" text NOT NULL,
	"status" text NOT NULL,
	"expires_at" timestamp with time zone,
	"order_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_reservations_code_uq" UNIQUE("code"),
	CONSTRAINT "stock_reservations_reference_uq" UNIQUE("reference"),
	CONSTRAINT "stock_reservations_status_check" CHECK ("catalog"."stock_reservations"."status" in ('PENDING', 'CONFIRMED', 'CONSUMED', 'RELEASED', 'EXPIRED')),
	CONSTRAINT "stock_reservations_expiry_check" CHECK (("catalog"."stock_reservations"."status" <> 'PENDING' or "catalog"."stock_reservations"."expires_at" is not null) and ("catalog"."stock_reservations"."status" <> 'CONFIRMED' or "catalog"."stock_reservations"."expires_at" is null))
);
--> statement-breakpoint
ALTER TABLE "catalog"."inventory_levels" ADD CONSTRAINT "inventory_levels_variant_id_product_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "catalog"."product_variants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."inventory_levels" ADD CONSTRAINT "inventory_levels_location_id_inventory_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "catalog"."inventory_locations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."inventory_movements" ADD CONSTRAINT "inventory_movements_variant_id_product_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "catalog"."product_variants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."inventory_movements" ADD CONSTRAINT "inventory_movements_location_id_inventory_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "catalog"."inventory_locations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."inventory_movements" ADD CONSTRAINT "inventory_movements_reservation_id_stock_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "catalog"."stock_reservations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."stock_reservation_items" ADD CONSTRAINT "stock_reservation_items_reservation_id_stock_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "catalog"."stock_reservations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."stock_reservation_items" ADD CONSTRAINT "stock_reservation_items_variant_id_product_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "catalog"."product_variants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."stock_reservation_items" ADD CONSTRAINT "stock_reservation_items_location_id_inventory_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "catalog"."inventory_locations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog"."stock_reservations" ADD CONSTRAINT "stock_reservations_order_id_orders_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("order_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_locations_default_uq" ON "catalog"."inventory_locations" USING btree ("is_default") WHERE "catalog"."inventory_locations"."is_default";--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_movements_request_uq" ON "catalog"."inventory_movements" USING btree ("request_key","variant_id","location_id") WHERE "catalog"."inventory_movements"."request_key" is not null;--> statement-breakpoint
CREATE INDEX "inventory_movements_variant_idx" ON "catalog"."inventory_movements" USING btree ("variant_id","sequence");--> statement-breakpoint
CREATE INDEX "inventory_movements_reservation_idx" ON "catalog"."inventory_movements" USING btree ("reservation_id");--> statement-breakpoint
CREATE INDEX "stock_reservation_items_variant_idx" ON "catalog"."stock_reservation_items" USING btree ("variant_id");--> statement-breakpoint
CREATE INDEX "stock_reservations_due_idx" ON "catalog"."stock_reservations" USING btree ("expires_at") WHERE "catalog"."stock_reservations"."status" = 'PENDING';--> statement-breakpoint
CREATE INDEX "stock_reservations_order_idx" ON "catalog"."stock_reservations" USING btree ("order_id");--> statement-breakpoint
ALTER TABLE "catalog"."inventory_movements" ADD COLUMN "order_id" integer;--> statement-breakpoint
ALTER TABLE "catalog"."inventory_movements" ADD CONSTRAINT "inventory_movements_order_id_orders_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("order_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inventory_movements_order_idx" ON "catalog"."inventory_movements" USING btree ("order_id");
