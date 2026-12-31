ALTER TYPE "public"."payment_method" ADD VALUE 'trade_in';--> statement-breakpoint
ALTER TABLE "sale_items" ADD COLUMN "cost_cents" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Backfill: custo atual do item (aquisição × quantidade + extras) como snapshot das vendas existentes (bigint: o produto passa de 2^31).
UPDATE "sale_items" si SET "cost_cents" = s."acquisition_cost_cents"::bigint * s."quantity" + coalesce((SELECT sum(c."amount_cents") FROM "stock_item_costs" c WHERE c."item_id" = s."id"), 0)
FROM "stock_items" s WHERE s."id" = si."stock_item_id";--> statement-breakpoint
ALTER TABLE "sale_payments" ADD COLUMN "fee_bps" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sale_payments" ADD COLUMN "fee_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sale_payments" ADD COLUMN "received_stock_item_id" uuid;--> statement-breakpoint
ALTER TABLE "sale_payments" ADD CONSTRAINT "sale_payments_received_stock_item_id_stock_items_id_fk" FOREIGN KEY ("received_stock_item_id") REFERENCES "public"."stock_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sales_sold_on_idx" ON "sales" USING btree ("sold_on") WHERE "sales"."canceled_on" is null;--> statement-breakpoint
ALTER TABLE "sale_payments" ADD CONSTRAINT "sale_payments_received_item_unique" UNIQUE("received_stock_item_id");--> statement-breakpoint
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_cost_nonneg" CHECK ("sale_items"."cost_cents" >= 0);--> statement-breakpoint
ALTER TABLE "sale_payments" ADD CONSTRAINT "sale_payments_fee" CHECK ("sale_payments"."fee_bps" between 0 and 2000 and "sale_payments"."fee_cents" between 0 and "sale_payments"."amount_cents" and ("sale_payments"."fee_bps" > 0 or "sale_payments"."fee_cents" = 0));--> statement-breakpoint
ALTER TABLE "sale_payments" ADD CONSTRAINT "sale_payments_fee_card_only" CHECK ("sale_payments"."method" in ('debit', 'credit') or ("sale_payments"."fee_bps" = 0 and "sale_payments"."fee_cents" = 0));--> statement-breakpoint
ALTER TABLE "sale_payments" ADD CONSTRAINT "sale_payments_received_item" CHECK (("sale_payments"."method"::text = 'trade_in') = ("sale_payments"."received_stock_item_id" is not null));