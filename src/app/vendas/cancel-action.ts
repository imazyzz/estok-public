"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/features/auth/session";
import { cancelSale } from "@/features/vendas/cancel";

export type CancelState = { ok: boolean; error?: string };

export async function cancelSaleAction(_prev: CancelState, formData: FormData): Promise<CancelState> {
  await requireUser();
  const saleId = formData.get("saleId");
  try {
    const result = await cancelSale(typeof saleId === "string" ? saleId : "");
    if (!result.ok) return { ok: false, error: result.error };
  } catch {
    // O service já registrou o erro.
    return { ok: false, error: "Não foi possível cancelar a venda. Tente de novo." };
  }
  revalidatePath("/estoque");
  revalidatePath("/vendas");
  revalidatePath("/vendas/nova");
  revalidatePath("/clientes/[id]", "page");
  return { ok: true };
}
