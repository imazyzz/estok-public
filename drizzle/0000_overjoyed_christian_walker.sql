CREATE TYPE "public"."extra_cost_type" AS ENUM('freight', 'repair', 'part', 'fee');--> statement-breakpoint
CREATE TYPE "public"."stock_condition" AS ENUM('new', 'used', 'refurbished');--> statement-breakpoint
CREATE TYPE "public"."stock_kind" AS ENUM('serialized', 'quantity');--> statement-breakpoint
CREATE TYPE "public"."stock_status" AS ENUM('in_stock', 'reserved', 'sold', 'in_repair', 'returned');--> statement-breakpoint
CREATE TABLE "stock_item_costs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"type" "extra_cost_type" NOT NULL,
	"amount_cents" integer NOT NULL,
	CONSTRAINT "stock_item_costs_amount_nonneg" CHECK ("stock_item_costs"."amount_cents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "stock_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "stock_kind" NOT NULL,
	"description" text NOT NULL,
	"category" text NOT NULL,
	"condition" "stock_condition" NOT NULL,
	"acquisition_cost_cents" integer NOT NULL,
	"intended_price_cents" integer NOT NULL,
	"supplier" text NOT NULL,
	"entered_on" date NOT NULL,
	"status" "stock_status" DEFAULT 'in_stock' NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"imei" text,
	"serial_number" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_items_imei_unique" UNIQUE("imei"),
	CONSTRAINT "stock_items_serial_number_unique" UNIQUE("serial_number"),
	CONSTRAINT "stock_items_costs_nonneg" CHECK ("stock_items"."acquisition_cost_cents" >= 0 and "stock_items"."intended_price_cents" >= 0),
	CONSTRAINT "stock_items_kind_identifiers" CHECK (("stock_items"."kind" = 'serialized' and "stock_items"."quantity" = 1 and ("stock_items"."imei" is not null or "stock_items"."serial_number" is not null))
        or ("stock_items"."kind" = 'quantity' and "stock_items"."quantity" >= 1 and "stock_items"."imei" is null and "stock_items"."serial_number" is null))
);
--> statement-breakpoint
ALTER TABLE "stock_item_costs" ADD CONSTRAINT "stock_item_costs_item_id_stock_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."stock_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stock_item_costs_item_idx" ON "stock_item_costs" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "stock_items_entered_idx" ON "stock_items" USING btree ("entered_on" DESC NULLS LAST,"created_at" DESC NULLS LAST);