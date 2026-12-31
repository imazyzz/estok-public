import "server-only";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { clients, saleItems, salePayments, sales, stockItemCosts, stockItems } from "@/db/schema";
import { clientIdSchema } from "@/features/clientes/schema";
import { DUPLICATE_FIELD, insertStockItem, uniqueViolation } from "@/features/stock/service";
import { fieldErrors } from "@/features/stock/schema";
import { logger } from "@/lib/logger";
import { lineCostCents, netCents } from "./calc";
import type { PaymentMethod } from "./constants";
import { createSaleSchema } from "./schema";

export type CreateResult = { ok: true; id: string } | { ok: false; errors: Record<string, string> };

export type PurchaseView = {
  id: string; clientId: string | null; clientName: string | null; soldOn: string; canceledOn: string | null; warrantyDays: number;
  discountCents: number; totalCents: number; netCents: number; // líquido = total − taxas de cartão
  items: { description: string; quantity: number; imei: string | null; serialNumber: string | null; priceCents: number }[];
  payments: {
    method: PaymentMethod; installments: number | null; amountCents: number; feeBps: number; feeCents: number;
    received: { id: string; description: string; imei: string | null; serialNumber: string | null } | null; // item recebido em troca
  }[];
};

const FOREIGN_KEY_VIOLATION = "23503";
const HISTORY_LIMIT = 50;

type PgCause = { code?: string; constraint?: string };
// Drizzle embrulha o erro do `pg` em `cause`.
const pgCause = (error: unknown): PgCause | undefined => (error as { cause?: PgCause })?.cause ?? (error as PgCause);

class ItemsUnavailable extends Error {}
class BadQuantity extends Error {
  constructor(readonly key: string, readonly text: string) { super(key); }
}
class TradeDuplicate extends Error {
  constructor(readonly key: string, readonly text: string) { super(key); }
}
const TRADE_SUPPLIER = "Troca (consumidor não identificado)";
const cap = (t: string) => t[0].toUpperCase() + t.slice(1);

/**
 * Registra a venda e dá baixa no estoque numa só transação. As linhas dos itens são travadas em ordem de id
 * (`FOR UPDATE`, sem deadlock entre vendas concorrentes) e só vendem se ainda estiverem `in_stock`: a segunda
 * venda do mesmo IMEI/S/N espera a primeira, vê `sold` e desfaz tudo. Item por quantidade vende k unidades (k ≤ restante):
 * o restante cai k e o item vira `sold` só ao chegar a 0. Serializado não muda de quantidade.
 */
export async function createSale(input: unknown): Promise<CreateResult> {
  const parsed = createSaleSchema.safeParse(input);
  if (!parsed.success) return { ok: false, errors: fieldErrors(parsed.error) };
  const v = parsed.data;
  const ids = v.items.map((i) => i.stockItemId);
  try {
    const id = await getDb().transaction(async (tx) => {
      const locked = await tx.select({ id: stockItems.id, status: stockItems.status, kind: stockItems.kind, unit: stockItems.acquisitionCostCents, quantity: stockItems.quantity })
        .from(stockItems).where(inArray(stockItems.id, ids)).orderBy(stockItems.id).for("update");
      if (locked.length !== ids.length || locked.some((row) => row.status !== "in_stock")) throw new ItemsUnavailable();
      const rowOf = (itemId: string) => locked.find((l) => l.id === itemId)!;
      v.items.forEach((i, n) => {
        const row = rowOf(i.stockItemId);
        if (row.kind === "serialized" && i.quantity !== 1) throw new BadQuantity(`items.${n}.quantity`, "Item serializado: quantidade 1.");
        if (i.quantity > row.quantity) throw new BadQuantity(`items.${n}.quantity`, `Só restam ${row.quantity} un. em estoque.`);
      });
      const extras = await tx.select({ itemId: stockItemCosts.itemId, total: sql<number>`sum(${stockItemCosts.amountCents})`.mapWith(Number) })
        .from(stockItemCosts).where(inArray(stockItemCosts.itemId, ids)).groupBy(stockItemCosts.itemId);
      // Extras já rateados a vendas ativas = custo da linha − aquisição × unidades (vendas canceladas não contam).
      const allocated = await tx.select({ itemId: saleItems.stockItemId, total: sql<number>`sum(${saleItems.costCents} - ${stockItems.acquisitionCostCents}::bigint * ${saleItems.quantity})`.mapWith(Number) })
        .from(saleItems).innerJoin(sales, eq(sales.id, saleItems.saleId)).innerJoin(stockItems, eq(stockItems.id, saleItems.stockItemId))
        .where(and(inArray(saleItems.stockItemId, ids), isNull(sales.canceledOn))).groupBy(saleItems.stockItemId);
      // Snapshot do custo da linha no momento da venda (custos extras posteriores não mudam vendas passadas).
      const cost = (itemId: string, k: number) => {
        const row = rowOf(itemId);
        const left = (extras.find((e) => e.itemId === itemId)?.total ?? 0) - (allocated.find((a) => a.itemId === itemId)?.total ?? 0);
        return lineCostCents(row.unit, k, left, row.quantity);
      };
      const [sale] = await tx.insert(sales).values({
        clientId: v.clientId ?? null, soldOn: v.soldOn, warrantyDays: v.warrantyDays, discountCents: v.discount, totalCents: v.totalCents,
      }).returning({ id: sales.id });
      await tx.insert(saleItems).values(v.items.map((i) => ({ saleId: sale.id, stockItemId: i.stockItemId, quantity: i.quantity, priceCents: i.price, costCents: cost(i.stockItemId, i.quantity) })));
      for (const i of v.items) {
        const row = rowOf(i.stockItemId);
        const set = row.kind === "serialized" ? { status: "sold" as const }
          : { quantity: sql`${stockItems.quantity} - ${i.quantity}`, ...(i.quantity === row.quantity && { status: "sold" as const }) };
        await tx.update(stockItems).set(set).where(eq(stockItems.id, i.stockItemId));
      }
      const supplier = v.payments.some((p) => p.trade) && v.clientId
        ? (await tx.select({ name: clients.name }).from(clients).where(eq(clients.id, v.clientId)))[0]?.name ?? TRADE_SUPPLIER
        : TRADE_SUPPLIER;
      const payments = [];
      for (const [n, p] of v.payments.entries()) {
        let receivedStockItemId: string | null = null;
        if (p.trade) {
          try {
            // Entra em estoque com custo = valor abatido; a mesma transação desfaz a venda se o IMEI/S/N já existir.
            receivedStockItemId = await insertStockItem(tx, {
              kind: "serialized", ...p.trade, acquisitionCost: p.amount, supplier, enteredOn: v.soldOn, freight: 0, repair: 0, part: 0, fee: 0,
            });
          } catch (error) {
            const dup = DUPLICATE_FIELD[uniqueViolation(error)?.constraint ?? ""];
            if (dup) throw new TradeDuplicate(`payments.${n}.trade${cap(dup[0])}`, dup[1]);
            throw error;
          }
        }
        payments.push({ saleId: sale.id, method: p.method, installments: p.installments, amountCents: p.amount, feeBps: p.feeBps, feeCents: p.feeCents, receivedStockItemId });
      }
      await tx.insert(salePayments).values(payments);
      return sale.id;
    });
    return { ok: true, id };
  } catch (error) {
    if (error instanceof TradeDuplicate) return { ok: false, errors: { [error.key]: error.text } };
    if (error instanceof BadQuantity) return { ok: false, errors: { [error.key]: error.text } };
    if (error instanceof ItemsUnavailable) return { ok: false, errors: { items: "Algum item não está mais em estoque. Atualize a lista e tente de novo." } };
    const cause = pgCause(error);
    if (cause?.code === FOREIGN_KEY_VIOLATION && cause.constraint === "sales_client_id_clients_id_fk") return { ok: false, errors: { clientId: "Cliente não encontrado." } };
    // Só código e constraint: a mensagem do driver pode citar valores da linha.
    logger.error({ code: cause?.code, constraint: cause?.constraint }, "Failed to create sale");
    throw error;
  }
}

async function loadSales(where?: ReturnType<typeof eq>): Promise<PurchaseView[]> {
  const db = getDb();
  const rows = await db.select({ sale: sales, clientName: clients.name }).from(sales).leftJoin(clients, eq(clients.id, sales.clientId))
    .where(where).orderBy(desc(sales.soldOn), desc(sales.createdAt), desc(sales.id)).limit(HISTORY_LIMIT);
  if (rows.length === 0) return [];
  const saleIds = rows.map((r) => r.sale.id);
  const [items, payments] = await Promise.all([
    db.select({ saleId: saleItems.saleId, description: stockItems.description, quantity: saleItems.quantity, imei: stockItems.imei, serialNumber: stockItems.serialNumber, priceCents: saleItems.priceCents })
      .from(saleItems).innerJoin(stockItems, eq(stockItems.id, saleItems.stockItemId)).where(inArray(saleItems.saleId, saleIds)).orderBy(saleItems.id),
    db.select({ pay: salePayments, description: stockItems.description, imei: stockItems.imei, serialNumber: stockItems.serialNumber })
      .from(salePayments).leftJoin(stockItems, eq(stockItems.id, salePayments.receivedStockItemId)).where(inArray(salePayments.saleId, saleIds)).orderBy(salePayments.id),
  ]);
  return rows.map(({ sale: s, clientName }) => {
    const pays = payments.filter((p) => p.pay.saleId === s.id);
    return {
      id: s.id, clientId: s.clientId, clientName, soldOn: s.soldOn, canceledOn: s.canceledOn, warrantyDays: s.warrantyDays, discountCents: s.discountCents,
      totalCents: s.totalCents, netCents: netCents(s.totalCents, pays.map((p) => p.pay.feeCents)),
      items: items.filter((i) => i.saleId === s.id).map((i) => ({ description: i.description, quantity: i.quantity, imei: i.imei, serialNumber: i.serialNumber, priceCents: i.priceCents })),
      payments: pays.map(({ pay, description, imei, serialNumber }) => ({
        method: pay.method, installments: pay.installments, amountCents: pay.amountCents, feeBps: pay.feeBps, feeCents: pay.feeCents,
        received: pay.receivedStockItemId && description ? { id: pay.receivedStockItemId, description, imei, serialNumber } : null,
      })),
    };
  });
}

/** Compras do cliente, da mais recente para a mais antiga (até 50). Id malformado -> vazio. */
export async function listClientPurchases(clientId: string): Promise<PurchaseView[]> {
  if (!clientIdSchema.safeParse(clientId).success) return [];
  return loadSales(eq(sales.clientId, clientId));
}

/** Últimas 50 vendas de todos os clientes (e sem cliente), da mais recente para a mais antiga. */
export const listRecentSales = () => loadSales();
