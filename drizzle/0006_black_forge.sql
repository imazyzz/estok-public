ALTER TABLE "stock_items" DROP CONSTRAINT "stock_items_kind_identifiers";--> statement-breakpoint
ALTER TABLE "sale_items" ADD COLUMN "quantity" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "stock_items" ADD CONSTRAINT "stock_items_kind_identifiers" CHECK (("stock_items"."kind" = 'serialized' and "stock_items"."quantity" = 1 and ("stock_items"."imei" is not null or "stock_items"."serial_number" is not null))
        or ("stock_items"."kind" = 'quantity' and "stock_items"."quantity" >= 0 and "stock_items"."imei" is null and "stock_items"."serial_number" is null));--> statement-breakpoint
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_quantity_positive" CHECK ("sale_items"."quantity" >= 1);--> statement-breakpoint
-- Backfill: até aqui todo lote por quantidade era vendido inteiro. Cada linha de venda passa a registrar o lote todo e o lote vendido fica com 0 restante (cancelar devolve a quantidade). Ordem importa: a linha lê o estoque antes do zerar.
UPDATE "sale_items" si SET "quantity" = s."quantity" FROM "stock_items" s WHERE s."id" = si."stock_item_id" AND s."kind" = 'quantity' AND s."quantity" >= 1;--> statement-breakpoint
UPDATE "stock_items" SET "quantity" = 0 WHERE "kind" = 'quantity' AND "status" = 'sold';
