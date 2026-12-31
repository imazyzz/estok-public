import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { stockItems } from "@/db/schema";
import { STATUSES, type Status } from "./constants";

/** `sold` só muda por venda/cancelamento: fora das trocas manuais, de origem e de destino. */
export const MANUAL_STATUSES = STATUSES.filter((s): s is Exclude<Status, "sold"> => s !== "sold");

export const changeStatusSchema = z.object({
  itemId: z.uuid("Item inválido."),
  status: z.enum(MANUAL_STATUSES, "Escolha um status válido."),
});

export type ChangeStatusResult = { ok: true } | { ok: false; error: string };

export async function changeItemStatus(input: unknown): Promise<ChangeStatusResult> {
  const parsed = changeStatusSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { itemId, status } = parsed.data;
  // Um UPDATE só: o filtro de origem não-vendida e a troca são atômicos, sem corrida com a venda.
  const rows = await getDb().update(stockItems).set({ status })
    .where(and(eq(stockItems.id, itemId), inArray(stockItems.status, MANUAL_STATUSES))).returning({ id: stockItems.id });
  return rows.length ? { ok: true } : { ok: false, error: "Item não encontrado ou vendido: o status não pode ser alterado." };
}
