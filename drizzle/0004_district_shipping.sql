CREATE TABLE "district_shipping_methods" (
	"district_id" integer PRIMARY KEY NOT NULL,
	"shipping_method_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shipping_price_history" (
	"shipping_method_id" integer NOT NULL,
	"price_version" integer NOT NULL,
	"previous_charge" numeric(12, 2),
	"charge" numeric(12, 2) NOT NULL,
	"changed_by_customer_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shipping_price_history_pk" PRIMARY KEY("shipping_method_id","price_version"),
	CONSTRAINT "shipping_price_history_charge_check" CHECK ("shipping_price_history"."charge" >= 0)
);
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "shipping_price_version" integer;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "shipping_base_charge" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "shipping_methods" ADD COLUMN "charge" numeric(12, 2) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "shipping_methods" ADD COLUMN "price_version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "shipping_methods" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "district_shipping_methods" ADD CONSTRAINT "district_shipping_methods_district_id_districts_district_id_fk" FOREIGN KEY ("district_id") REFERENCES "public"."districts"("district_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "district_shipping_methods" ADD CONSTRAINT "district_shipping_methods_shipping_method_id_shipping_methods_shipping_method_id_fk" FOREIGN KEY ("shipping_method_id") REFERENCES "public"."shipping_methods"("shipping_method_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipping_price_history" ADD CONSTRAINT "shipping_price_history_shipping_method_id_shipping_methods_shipping_method_id_fk" FOREIGN KEY ("shipping_method_id") REFERENCES "public"."shipping_methods"("shipping_method_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "district_shipping_methods_method_idx" ON "district_shipping_methods" USING btree ("shipping_method_id");--> statement-breakpoint
CREATE UNIQUE INDEX "shipping_methods_name_uq" ON "shipping_methods" USING btree (lower("name")) WHERE "shipping_methods"."archived_at" is null;--> statement-breakpoint
ALTER TABLE "shipping_methods" ADD CONSTRAINT "shipping_methods_charge_check" CHECK ("shipping_methods"."charge" >= 0);--> statement-breakpoint
ALTER TABLE "shipping_methods" ADD CONSTRAINT "shipping_methods_price_version_check" CHECK ("shipping_methods"."price_version" >= 1);--> statement-breakpoint
INSERT INTO "shipping_price_history" ("shipping_method_id", "price_version", "charge") SELECT "shipping_method_id", "price_version", "charge" FROM "shipping_methods";
