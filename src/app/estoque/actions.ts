"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/features/auth/session";
import { createStockItem } from "@/features/stock/service";

export type FormState = { ok: boolean; errors: Record<string, string>; values: Record<string, string> };

export async function createStockItemAction(_prev: FormState, formData: FormData): Promise<FormState> {
  // A página protegida não protege a action: ela é um endpoint próprio.
  await requireUser();
  const values = Object.fromEntries([...formData].filter((entry): entry is [string, string] => typeof entry[1] === "string" && !entry[0].startsWith("$ACTION_")));
  try {
    const result = await createStockItem(values);
    if (!result.ok) return { ok: false, errors: result.errors, values };
    revalidatePath("/estoque");
    return { ok: true, errors: {}, values: {} };
  } catch {
    // O service já registrou o erro; devolve os dados digitados em vez de derrubar a tela.
    return { ok: false, errors: { form: "Não foi possível salvar. Tente de novo." }, values };
  }
}
