CREATE TABLE "widget_zone_products" (
	"zone_id" integer NOT NULL,
	"product_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "widget_zone_products_pk" PRIMARY KEY("zone_id","product_id"),
	CONSTRAINT "widget_zone_products_position_check" CHECK ("widget_zone_products"."position" >= 0)
);
--> statement-breakpoint
CREATE TABLE "widget_zones" (
	"zone_id" integer PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"system_name" text NOT NULL,
	"description" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "widget_zones_name_check" CHECK (btrim("widget_zones"."name") <> ''),
	CONSTRAINT "widget_zones_system_name_check" CHECK ("widget_zones"."system_name" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length("widget_zones"."system_name") <= 64),
	CONSTRAINT "widget_zones_dates_check" CHECK ("widget_zones"."ends_at" > "widget_zones"."starts_at")
);
--> statement-breakpoint
ALTER TABLE "widget_zone_products" ADD CONSTRAINT "widget_zone_products_zone_id_widget_zones_zone_id_fk" FOREIGN KEY ("zone_id") REFERENCES "public"."widget_zones"("zone_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "widget_zone_products" ADD CONSTRAINT "widget_zone_products_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "catalog"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "widget_zone_products_order_idx" ON "widget_zone_products" USING btree ("zone_id","position","product_id");--> statement-breakpoint
CREATE INDEX "widget_zone_products_product_idx" ON "widget_zone_products" USING btree ("product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "widget_zones_name_uq" ON "widget_zones" USING btree (lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "widget_zones_system_name_uq" ON "widget_zones" USING btree ("system_name");--> statement-breakpoint
CREATE INDEX "widget_zones_active_order_idx" ON "widget_zones" USING btree ("is_active","display_order","zone_id");