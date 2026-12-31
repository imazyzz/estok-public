import { sql } from "drizzle-orm";
import { check, date, index, integer, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { CONDITIONS, EXTRA_COST_TYPES, KINDS, STATUSES } from "../../features/stock/constants";

export const stockKind = pgEnum("stock_kind", KINDS);
export const stockCondition = pgEnum("stock_condition", CONDITIONS);
export const stockStatus = pgEnum("stock_status", STATUSES);
export const extraCostType = pgEnum("extra_cost_type", EXTRA_COST_TYPES);

// Valores em centavos (integer). Uma loja por conta no MVP: IMEI/S/N únicos globalmente.
export const stockItems = pgTable(
  "stock_items",
  {
    id: uuid().primaryKey().defaultRandom(),
    kind: stockKind().notNull(),
    description: text().notNull(),
    category: text().notNull(),
    condition: stockCondition().notNull(),
    // Custo por unidade. `quantity`: serializado = 1 sempre; por quantidade = unidades RESTANTES (0 = lote vendido por inteiro).
    acquisitionCostCents: integer("acquisition_cost_cents").notNull(),
    intendedPriceCents: integer("intended_price_cents").notNull(),
    supplier: text().notNull(),
    enteredOn: date("entered_on", { mode: "string" }).notNull(),
    status: stockStatus().notNull().default("in_stock"),
    quantity: integer().notNull().default(1),
    imei: text().unique("stock_items_imei_unique"),
    serialNumber: text("serial_number").unique("stock_items_serial_number_unique"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("stock_items_costs_nonneg", sql`${t.acquisitionCostCents} >= 0 and ${t.intendedPriceCents} >= 0`),
    check(
      "stock_items_kind_identifiers",
      sql`(${t.kind} = 'serialized' and ${t.quantity} = 1 and (${t.imei} is not null or ${t.serialNumber} is not null))
        or (${t.kind} = 'quantity' and ${t.quantity} >= 0 and ${t.imei} is null and ${t.serialNumber} is null)`,
    ),
    index("stock_items_entered_idx").on(t.enteredOn.desc(), t.createdAt.desc()),
  ],
);

// Só o necessário para somar o custo total do item.
export const stockItemCosts = pgTable(
  "stock_item_costs",
  {
    id: uuid().primaryKey().defaultRandom(),
    itemId: uuid("item_id").notNull().references(() => stockItems.id, { onDelete: "cascade" }),
    type: extraCostType().notNull(),
    amountCents: integer("amount_cents").notNull(),
  },
  (t) => [check("stock_item_costs_amount_nonneg", sql`${t.amountCents} >= 0`), index("stock_item_costs_item_idx").on(t.itemId)],
);
