import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { clients, salePayments, sales } from "@/db/schema";
import { z } from "zod";

// Só id e nome do cliente: telefone e CPF nunca saem daqui.
export type TradeInOrigin = { saleId: string; soldOn: string; canceledOn: string | null; client: { id: string; name: string } | null };

/** Venda em que o item entrou como troca (nulo se o item não veio de troca ou o id é inválido). */
export async function getTradeInOrigin(itemId: string): Promise<TradeInOrigin | null> {
  if (!z.uuid().safeParse(itemId).success) return null;
  const [row] = await getDb().select({ saleId: sales.id, soldOn: sales.soldOn, canceledOn: sales.canceledOn, clientId: clients.id, clientName: clients.name })
    .from(salePayments).innerJoin(sales, eq(sales.id, salePayments.saleId)).leftJoin(clients, eq(clients.id, sales.clientId))
    .where(eq(salePayments.receivedStockItemId, itemId)).limit(1);
  if (!row) return null;
  return { saleId: row.saleId, soldOn: row.soldOn, canceledOn: row.canceledOn, client: row.clientId && row.clientName ? { id: row.clientId, name: row.clientName } : null };
}
