import "server-only";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { saleItems, sales, stockItems } from "@/db/schema";
import { clientIdSchema } from "@/features/clientes/schema";
import { logger } from "@/lib/logger";
import { todayInFortaleza } from "@/lib/dates";

export type CancelResult = { ok: true } | { ok: false; error: string };

class SaleNotFound extends Error {}
class AlreadyCanceled extends Error {}
class ItemsChanged extends Error {}

type PgCause = { code?: string; constraint?: string };
const pgCause = (error: unknown): PgCause | undefined => (error as { cause?: PgCause })?.cause ?? (error as PgCause);

/**
 * Cancela a venda numa só transação: trava a venda e depois os itens (ordem de id; `createSale` nunca trava
 * uma venda existente, então não há ciclo), recusa venda já cancelada, devolve os itens (serializado: `in_stock`; por quantidade: soma as unidades vendidas e reabre se tinha zerado) e marca
 * `canceled_on`. A venda continua no histórico. Cancelamentos simultâneos: o segundo espera e vê `canceled_on`.
 */
export async function cancelSale(saleId: unknown): Promise<CancelResult> {
  const parsed = clientIdSchema.safeParse(saleId); // mesmo formato: UUID
  if (!parsed.success) return { ok: false, error: "Venda não encontrada." };
  const id = parsed.data;
  try {
    await getDb().transaction(async (tx) => {
      const [sale] = await tx.select({ canceledOn: sales.canceledOn }).from(sales).where(eq(sales.id, id)).for("update");
      if (!sale) throw new SaleNotFound();
      if (sale.canceledOn) throw new AlreadyCanceled();
      const lines = await tx.select({ stockItemId: saleItems.stockItemId, quantity: saleItems.quantity }).from(saleItems).where(eq(saleItems.saleId, id));
      const itemIds = lines.map((l) => l.stockItemId);
      const locked = await tx.select({ id: stockItems.id, kind: stockItems.kind }).from(stockItems).where(inArray(stockItems.id, itemIds)).orderBy(stockItems.id).for("update");
      if (locked.length !== new Set(itemIds).size) throw new ItemsChanged();
      for (const line of lines) {
        // Serializado: venda ativa implica `sold`; se não estiver, desfaz tudo em vez de restaurar às cegas.
        // Por quantidade: devolve as unidades vendidas; só reabre (`sold` -> `in_stock`) se o lote tinha zerado.
        const serialized = locked.find((l) => l.id === line.stockItemId)?.kind === "serialized";
        const restored = await tx.update(stockItems)
          .set(serialized ? { status: "in_stock" } : { quantity: sql`${stockItems.quantity} + ${line.quantity}`, status: sql`case when ${stockItems.status} = 'sold' then 'in_stock'::stock_status else ${stockItems.status} end` })
          .where(and(eq(stockItems.id, line.stockItemId), serialized ? eq(stockItems.status, "sold") : undefined)).returning({ id: stockItems.id });
        if (restored.length !== 1) throw new ItemsChanged();
      }
      await tx.update(sales).set({ canceledOn: todayInFortaleza() }).where(and(eq(sales.id, id), isNull(sales.canceledOn)));
    });
    return { ok: true };
  } catch (error) {
    if (error instanceof SaleNotFound) return { ok: false, error: "Venda não encontrada." };
    if (error instanceof AlreadyCanceled) return { ok: false, error: "Esta venda já foi cancelada." };
    if (error instanceof ItemsChanged) {
      logger.error({ saleId: id }, "Sale items not sold on cancel");
      return { ok: false, error: "Não foi possível cancelar: algum item mudou de situação." };
    }
    const cause = pgCause(error);
    logger.error({ code: cause?.code, constraint: cause?.constraint }, "Failed to cancel sale");
    throw error;
  }
}
