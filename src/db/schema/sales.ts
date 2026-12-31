import { sql } from "drizzle-orm";
import { bigint, check, date, index, integer, pgEnum, pgTable, timestamp, uuid } from "drizzle-orm/pg-core";
import { PAYMENT_METHODS } from "../../features/vendas/constants";
import { clients } from "./clients";
import { stockItems } from "./stock";

export const paymentMethod = pgEnum("payment_method", PAYMENT_METHODS);

// Valores em centavos (integer). `client_id` nulo = consumidor não identificado. `canceled_on` (AAAA-MM-DD em
// America/Fortaleza) preenchido = venda cancelada; a linha fica no histórico. Sem edição nem estorno parcial.
export const sales = pgTable(
  "sales",
  {
    id: uuid().primaryKey().defaultRandom(),
    clientId: uuid("client_id").references(() => clients.id, { onDelete: "restrict" }),
    soldOn: date("sold_on", { mode: "string" }).notNull(),
    warrantyDays: integer("warranty_days").notNull().default(0),
    discountCents: integer("discount_cents").notNull().default(0),
    totalCents: integer("total_cents").notNull(),
    canceledOn: date("canceled_on", { mode: "string" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("sales_amounts", sql`${t.discountCents} >= 0 and ${t.totalCents} > 0`),
    check("sales_warranty_days", sql`${t.warrantyDays} between 0 and 1825`),
    index("sales_client_idx").on(t.clientId, t.soldOn.desc(), t.createdAt.desc()),
    index("sales_sold_on_idx").on(t.soldOn).where(sql`${t.canceledOn} is null`),
  ],
);

// `price_cents` = total da linha em centavos; `quantity` = unidades vendidas (item por quantidade pode ser vendido em parte; serializado = 1). A baixa de estoque é garantida
// por lock + status na transação da venda, não por UNIQUE: o cancelamento reabre o item (o mesmo item pode ter várias vendas).
export const saleItems = pgTable(
  "sale_items",
  {
    id: uuid().primaryKey().defaultRandom(),
    saleId: uuid("sale_id").notNull().references(() => sales.id, { onDelete: "cascade" }),
    stockItemId: uuid("stock_item_id").notNull().references(() => stockItems.id, { onDelete: "restrict" }),
    quantity: integer().notNull().default(1),
    priceCents: integer("price_cents").notNull(),
    // Custo da linha (aquisição × unidades vendidas + custos extras rateados), congelado em `createSale`.
    costCents: bigint("cost_cents", { mode: "number" }).notNull().default(0),
  },
  (t) => [
    check("sale_items_quantity_positive", sql`${t.quantity} >= 1`),
    check("sale_items_price_positive", sql`${t.priceCents} > 0`),
    check("sale_items_cost_nonneg", sql`${t.costCents} >= 0`),
    index("sale_items_sale_idx").on(t.saleId),
    index("sale_items_stock_item_idx").on(t.stockItemId),
  ],
);

export const salePayments = pgTable(
  "sale_payments",
  {
    id: uuid().primaryKey().defaultRandom(),
    saleId: uuid("sale_id").notNull().references(() => sales.id, { onDelete: "cascade" }),
    method: paymentMethod().notNull(),
    installments: integer(),
    amountCents: integer("amount_cents").notNull(),
    // Taxa de cartão (só débito/crédito): percentual em bps e valor em centavos (arredondado para cima na metade).
    feeBps: integer("fee_bps").notNull().default(0),
    feeCents: integer("fee_cents").notNull().default(0),
    // Troca: item recebido, criado na mesma transação da venda. Cancelar a venda não mexe nele (decisão manual).
    receivedStockItemId: uuid("received_stock_item_id").unique("sale_payments_received_item_unique").references(() => stockItems.id, { onDelete: "restrict" }),
  },
  (t) => [
    check("sale_payments_amount_positive", sql`${t.amountCents} > 0`),
    check("sale_payments_fee", sql`${t.feeBps} between 0 and 2000 and ${t.feeCents} between 0 and ${t.amountCents} and (${t.feeBps} > 0 or ${t.feeCents} = 0)`),
    check("sale_payments_fee_card_only", sql`${t.method} in ('debit', 'credit') or (${t.feeBps} = 0 and ${t.feeCents} = 0)`),
    // `::text`: o valor novo do enum não pode ser usado na transação que o cria (migração 0005).
    check("sale_payments_received_item", sql`(${t.method}::text = 'trade_in') = (${t.receivedStockItemId} is not null)`),
    // Sem `or` com NULL: um CHECK que dá NULL passa. Parcelas existem se e só se for crédito.
    check(
      "sale_payments_installments",
      sql`(${t.method} = 'credit') = (${t.installments} is not null) and (${t.installments} is null or ${t.installments} between 1 and 12)`,
    ),
    index("sale_payments_sale_idx").on(t.saleId),
  ],
);
