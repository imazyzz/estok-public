"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/features/auth/session";
import { createClient } from "@/features/clientes/service";

const FIELDS = ["name", "phone", "cpf"];

export type FormState = { ok: boolean; errors: Record<string, string>; values: Record<string, string>; id?: string };

export async function createClientAction(_prev: FormState, formData: FormData): Promise<FormState> {
  // A página protegida não protege a action: ela é um endpoint próprio.
  await requireUser();
  // Só os campos conhecidos: nada além deles é repassado ou devolvido ao cliente.
  const values = Object.fromEntries(FIELDS.flatMap((key) => { const v = formData.get(key); return typeof v === "string" ? [[key, v]] : []; }));
  try {
    const result = await createClient(values);
    if (!result.ok) return { ok: false, errors: result.errors, values };
    revalidatePath("/clientes");
    return { ok: true, errors: {}, values: {}, id: result.id };
  } catch {
    // O service já registrou o erro; devolve os dados digitados em vez de derrubar a tela.
    return { ok: false, errors: { form: "Não foi possível salvar. Tente de novo." }, values };
  }
}
