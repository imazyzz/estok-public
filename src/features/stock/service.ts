import "server-only";
import { and, count, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { getDb } from "@/db";
import { saleItems, sales, stockItemCosts, stockItems } from "@/db/schema";
import { logger } from "@/lib/logger";
import { EXTRA_COST_TYPES, type Condition, type Kind, type Status } from "./constants";
import { createStockItemSchema, fieldErrors, type CreateStockItem, searchPatterns, searchQuerySchema } from "./schema";

export type StockItemView = {
  id: string; kind: Kind; description: string; category: string; condition: Condition; status: Status;
  quantity: number; imei: string | null; serialNumber: string | null; supplier: string; enteredOn: string;
  acquisitionCostCents: number; intendedPriceCents: number;
  /** Soma dos extras cadastrados. */
  extraCostsCents: number;
  /** Extras já rateados a vendas ativas (só lote por quantidade). */
  allocatedCents: number;
  /** Σ custo congelado das linhas de venda ativas. */
  soldCostCents: number;
  /** Custo do que resta: aquisição × quantidade + extras − rateados (≥ 0). */
  totalCostCents: number;
};

export type CreateResult = { ok: true; id: string } | { ok: false; errors: Record<string, string> };

export const LIST_LIMIT = 100;
const UNIQUE_VIOLATION = "23505";
export const DUPLICATE_FIELD: Record<string, [string, string]> = {
  stock_items_imei_unique: ["imei", "IMEI já cadastrado."],
  stock_items_serial_number_unique: ["serialNumber", "S/N já cadastrado."],
};

// Drizzle embrulha o erro do `pg` em `cause`.
export function uniqueViolation(error: unknown): { constraint?: string } | null {
  const cause = (error as { cause?: { code?: string; constraint?: string } })?.cause ?? (error as { code?: string; constraint?: string });
  return cause?.code === UNIQUE_VIOLATION ? cause : null;
}

export type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

/** Insere item + custos extras dentro de uma transação já aberta (também usado pela troca em vendas). */
export async function insertStockItem(tx: Tx, v: CreateStockItem): Promise<string> {
  const serial = v.kind === "serialized";
  const [row] = await tx.insert(stockItems).values({
    kind: v.kind, description: v.description, category: v.category, condition: v.condition,
    acquisitionCostCents: v.acquisitionCost, intendedPriceCents: v.intendedPrice,
    supplier: v.supplier, enteredOn: v.enteredOn,
    quantity: serial ? 1 : v.quantity,
    imei: serial ? v.imei ?? null : null,
    serialNumber: serial ? v.serialNumber ?? null : null,
  }).returning({ id: stockItems.id });
  const extras = EXTRA_COST_TYPES.map((type) => ({ itemId: row.id, type, amountCents: v[type] })).filter((e) => e.amountCents > 0);
  if (extras.length) await tx.insert(stockItemCosts).values(extras);
  return row.id;
}

export async function createStockItem(input: unknown): Promise<CreateResult> {
  const parsed = createStockItemSchema.safeParse(input);
  if (!parsed.success) return { ok: false, errors: fieldErrors(parsed.error) };
  try {
    const id = await getDb().transaction((tx) => insertStockItem(tx, parsed.data));
    return { ok: true, id };
  } catch (error) {
    const violation = uniqueViolation(error);
    const duplicate = violation?.constraint ? DUPLICATE_FIELD[violation.constraint] : undefined;
    if (duplicate) return { ok: false, errors: { [duplicate[0]]: duplicate[1] } };
    const cause = (error as { cause?: { code?: string; constraint?: string } })?.cause;
    logger.error({ code: cause?.code, constraint: cause?.constraint }, "Failed to create stock item");
    throw error;
  }
}

// Drizzle omite o nome da tabela em consultas de uma tabela só; na subquery isso viraria `stock_item_costs.id`.
// Rateado = Σ(custo da linha − aquisição × unidades) das vendas ativas; só lote por quantidade (serializado vendido mantém o custo inteiro).
export const costSql = (() => {
  const extra = sql<number>`coalesce((select sum(c.amount_cents) from ${stockItemCosts} c where c.item_id = "stock_items"."id"), 0)`.mapWith(Number);
  const alloc = sql<number>`case when "stock_items"."kind" = 'quantity' then coalesce((select sum(si.cost_cents - "stock_items"."acquisition_cost_cents"::bigint * si.quantity) from ${saleItems} si join ${sales} sl on sl.id = si.sale_id where si.stock_item_id = "stock_items"."id" and sl.canceled_on is null), 0) else 0 end`.mapWith(Number);
  const sold = sql<number>`coalesce((select sum(si.cost_cents) from ${saleItems} si join ${sales} sl on sl.id = si.sale_id where si.stock_item_id = "stock_items"."id" and sl.canceled_on is null), 0)`.mapWith(Number);
  const remaining = sql<number>`greatest("stock_items"."acquisition_cost_cents"::bigint * "stock_items"."quantity" + ${extra} - ${alloc}, 0)`.mapWith(Number);
  return { extra, alloc, sold, remaining };
})();

async function select(where?: SQL): Promise<StockItemView[]> {
  const rows = await getDb().select({
    id: stockItems.id, kind: stockItems.kind, description: stockItems.description, category: stockItems.category,
    condition: stockItems.condition, status: stockItems.status, quantity: stockItems.quantity, imei: stockItems.imei,
    serialNumber: stockItems.serialNumber, supplier: stockItems.supplier, enteredOn: stockItems.enteredOn,
    acquisitionCostCents: stockItems.acquisitionCostCents, intendedPriceCents: stockItems.intendedPriceCents,
    extraCostsCents: costSql.extra, allocatedCents: costSql.alloc, soldCostCents: costSql.sold, totalCostCents: costSql.remaining,
  }).from(stockItems).where(where).orderBy(desc(stockItems.enteredOn), desc(stockItems.createdAt), desc(stockItems.id)).limit(LIST_LIMIT);
  return rows;
}

export function listStockItems() {
  return select();
}

/** Filtro da busca; `null` = termo inválido (nada a achar), `undefined` = sem filtro. */
function searchWhere(query: string | undefined, status?: Status) {
  const parsed = searchQuerySchema.safeParse(query ?? "");
  if (!parsed.success) return null;
  const byStatus = status && eq(stockItems.status, status);
  if (!parsed.data) return byStatus;
  const { imei, serial } = searchPatterns(parsed.data);
  return and(byStatus, or(imei ? ilike(stockItems.imei, imei) : undefined, ilike(stockItems.serialNumber, serial), ilike(stockItems.description, serial), ilike(stockItems.category, serial)));
}

/** Busca por trecho de IMEI/S/N/descrição/categoria (sem diferenciar maiúsculas), opcionalmente só um status; vazio lista tudo, termo inválido não acha nada. */
export async function searchStockItems(query: string | undefined, status?: Status): Promise<StockItemView[]> {
  const where = searchWhere(query, status);
  return where === null ? [] : select(where);
}

/** Total de itens que a mesma busca acha, sem o limite da lista. */
export async function countStockItems(query: string | undefined, status?: Status): Promise<number> {
  const where = searchWhere(query, status);
  if (where === null) return 0;
  const [row] = await getDb().select({ n: count() }).from(stockItems).where(where);
  return row.n;
}
