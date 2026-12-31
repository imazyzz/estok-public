"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/features/auth/session";
import { formErrors, saleInputFromForm } from "@/features/vendas/schema";
import { createSale } from "@/features/vendas/service";

export type FormState = { ok: boolean; errors: Record<string, string>; values: Record<string, string> };

export async function createSaleAction(_prev: FormState, formData: FormData): Promise<FormState> {
  // A página protegida não protege a action: ela é um endpoint próprio.
  await requireUser();
  const values = Object.fromEntries([...formData].filter((entry): entry is [string, string] => typeof entry[1] === "string" && !entry[0].startsWith("$ACTION_")));
  const input = saleInputFromForm(values);
  try {
    const result = await createSale(input);
    if (!result.ok) return { ok: false, errors: formErrors(result.errors, input), values };
    revalidatePath("/vendas");
    revalidatePath("/vendas/nova");
    revalidatePath("/estoque");
    revalidatePath("/clientes/[id]", "page");
    return { ok: true, errors: {}, values: {} };
  } catch {
    // O service já registrou o erro; devolve os dados digitados em vez de derrubar a tela.
    return { ok: false, errors: { form: "Não foi possível registrar a venda. Tente de novo." }, values };
  }
}
