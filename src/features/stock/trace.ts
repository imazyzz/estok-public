import "server-only";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { clients, saleItems, sales } from "@/db/schema";
import { warrantyEndsOn } from "@/features/vendas/calc";
import type { Status } from "./constants";
import { searchStockItems, type StockItemView } from "./service";

// Cliente só com id e nome: telefone e CPF nunca saem daqui.
export type SaleTrace = {
  soldOn: string; warrantyDays: number; warrantyEndsOn: string;
  buyer: { id: string; name: string } | null;
};
export type StockTraceView = StockItemView & { sale: SaleTrace | null };

/** Busca por trecho de IMEI/S/N/descrição/categoria, com filtro de status opcional; itens vendidos trazem comprador, data da venda e garantia (venda mais recente não cancelada). */
export async function searchStockTrace(query: string | undefined, status?: Status): Promise<StockTraceView[]> {
  const items = await searchStockItems(query, status);
  const soldIds = items.filter((i) => i.status === "sold").map((i) => i.id);
  const bySaleItem = new Map<string, SaleTrace>();
  if (soldIds.length > 0) {
    const rows = await getDb().select({
      stockItemId: saleItems.stockItemId, soldOn: sales.soldOn, warrantyDays: sales.warrantyDays,
      buyerId: clients.id, buyerName: clients.name,
    }).from(saleItems)
      .innerJoin(sales, eq(sales.id, saleItems.saleId))
      .leftJoin(clients, eq(clients.id, sales.clientId))
      .where(and(inArray(saleItems.stockItemId, soldIds), isNull(sales.canceledOn)))
      .orderBy(desc(sales.soldOn), desc(sales.createdAt), desc(sales.id));
    for (const r of rows) {
      if (bySaleItem.has(r.stockItemId)) continue; // já veio a venda mais recente
      bySaleItem.set(r.stockItemId, {
        soldOn: r.soldOn, warrantyDays: r.warrantyDays, warrantyEndsOn: warrantyEndsOn(r.soldOn, r.warrantyDays),
        buyer: r.buyerId && r.buyerName ? { id: r.buyerId, name: r.buyerName } : null,
      });
    }
  }
  return items.map((i) => ({ ...i, sale: bySaleItem.get(i.id) ?? null }));
}
