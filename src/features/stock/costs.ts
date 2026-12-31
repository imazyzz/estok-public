import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { stockItemCosts, stockItems } from "@/db/schema";
import { MAX_CENTS } from "@/lib/money";
import { EXTRA_COST_TYPES, type Condition, type ExtraCostType, type Kind, type Status } from "./constants";
import { costSql } from "./service";
import { fieldErrors, money } from "./schema";

/** Teto dos custos extras de um item: soma máxima < 2^31, então `integer` e `sum` nunca estouram. */
export const MAX_EXTRA_TOTAL_CENTS = MAX_CENTS;

export const addCostSchema = z.object({
  itemId: z.uuid("Item inválido."),
  type: z.enum(EXTRA_COST_TYPES, "Escolha o tipo do custo."),
  amount: money("Valor").refine((c) => c > 0, "Informe um valor maior que zero."),
});

export type AddCostResult = { ok: true } | { ok: false; errors: Record<string, string> };

export async function addExtraCost(input: unknown): Promise<AddCostResult> {
  const parsed = addCostSchema.safeParse(input);
  if (!parsed.success) return { ok: false, errors: fieldErrors(parsed.error) };
  const { itemId, type, amount } = parsed.data;
  return getDb().transaction(async (tx): Promise<AddCostResult> => {
    // Trava o item: dois custos concorrentes não passam juntos pelo teto.
    const [item] = await tx.select({ status: stockItems.status }).from(stockItems).where(eq(stockItems.id, itemId)).for("update");
    if (!item) return { ok: false, errors: { form: "Item não encontrado." } };
    if (item.status === "sold") return { ok: false, errors: { form: "Item vendido: não é possível alterar o custo." } };
    const [{ total }] = await tx.select({ total: sql<number>`coalesce(sum(${stockItemCosts.amountCents}), 0)`.mapWith(Number) })
      .from(stockItemCosts).where(eq(stockItemCosts.itemId, itemId));
    if (total + amount > MAX_EXTRA_TOTAL_CENTS) return { ok: false, errors: { amount: "Custos extras do item passariam de R$ 1.000.000,00." } };
    await tx.insert(stockItemCosts).values({ itemId, type, amountCents: amount });
    return { ok: true };
  });
}

export const removeCostSchema = z.object({ itemId: z.uuid("Item inválido."), costId: z.uuid("Custo inválido.") });

export type RemoveCostResult = { ok: true } | { ok: false; error: string };

export async function removeExtraCost(input: unknown): Promise<RemoveCostResult> {
  const parsed = removeCostSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { itemId, costId } = parsed.data;
  return getDb().transaction(async (tx): Promise<RemoveCostResult> => {
    // Mesma trava do `addExtraCost` e da venda: o custo não some enquanto o item é vendido.
    const [item] = await tx.select({ status: stockItems.status }).from(stockItems).where(eq(stockItems.id, itemId)).for("update");
    if (!item) return { ok: false, error: "Item não encontrado." };
    if (item.status === "sold") return { ok: false, error: "Item vendido: não é possível alterar o custo." };
    const [{ extra, alloc }] = await tx.select({ extra: costSql.extra, alloc: costSql.alloc }).from(stockItems).where(eq(stockItems.id, itemId));
    const [cost] = await tx.select({ amount: stockItemCosts.amountCents }).from(stockItemCosts).where(and(eq(stockItemCosts.id, costId), eq(stockItemCosts.itemId, itemId)));
    if (cost && extra - cost.amount < alloc) return { ok: false, error: "Custo já rateado em venda ativa: cancele a venda para removê-lo." };
    const rows = await tx.delete(stockItemCosts).where(and(eq(stockItemCosts.id, costId), eq(stockItemCosts.itemId, itemId))).returning({ id: stockItemCosts.id });
    return rows.length ? { ok: true } : { ok: false, error: "Custo não encontrado." };
  });
}

export type StockItemDetail = {
  id: string; kind: Kind; description: string; category: string; condition: Condition; status: Status;
  quantity: number; imei: string | null; serialNumber: string | null; supplier: string; enteredOn: string;
  acquisitionCostCents: number; intendedPriceCents: number; extraCostsCents: number; allocatedCents: number; soldCostCents: number; totalCostCents: number;
  costs: { id: string; type: ExtraCostType; amountCents: number }[];
};

export async function getStockItemDetail(id: string): Promise<StockItemDetail | null> {
  if (!z.uuid().safeParse(id).success) return null;
  const db = getDb();
  const [item] = await db.select().from(stockItems).where(eq(stockItems.id, id)).limit(1);
  if (!item) return null;
  const costs = await db.select({ id: stockItemCosts.id, type: stockItemCosts.type, amountCents: stockItemCosts.amountCents })
    .from(stockItemCosts).where(eq(stockItemCosts.itemId, id)).orderBy(asc(stockItemCosts.id)).limit(200);
  const [agg] = await db.select({ extra: costSql.extra, alloc: costSql.alloc, sold: costSql.sold, remaining: costSql.remaining }).from(stockItems).where(eq(stockItems.id, id));
  return {
    id: item.id, kind: item.kind, description: item.description, category: item.category, condition: item.condition,
    status: item.status, quantity: item.quantity, imei: item.imei, serialNumber: item.serialNumber, supplier: item.supplier,
    enteredOn: item.enteredOn, acquisitionCostCents: item.acquisitionCostCents, intendedPriceCents: item.intendedPriceCents,
    extraCostsCents: agg.extra, allocatedCents: agg.alloc, soldCostCents: agg.sold, totalCostCents: agg.remaining, costs,
  };
}
