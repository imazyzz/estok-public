import { z } from "zod";
import { normalizeCpf, normalizePhone } from "./validators";

// Entrada vem de formulário (tudo string). Telefone e CPF saem só com dígitos.
const blankToUndefined = (value: unknown) => (typeof value === "string" && value.trim() === "" ? undefined : value);

export const createClientSchema = z.object({
  name: z.string({ error: "Informe o nome." }).trim().min(1, "Informe o nome.").max(120, "Use até 120 caracteres.")
    .refine((v) => !/\p{Cc}/u.test(v), "Nome com caracteres inválidos."),
  phone: z.string({ error: "Informe o telefone." }).trim().min(1, "Informe o telefone.").max(20, "Telefone inválido. Use DDD + número, ex.: (85) 98765-4321.")
    .transform((v, ctx) => {
      const phone = normalizePhone(v);
      if (!phone) ctx.addIssue({ code: "custom", message: "Telefone inválido. Use DDD + número, ex.: (85) 98765-4321." });
      return phone ?? z.NEVER;
    }),
  cpf: z.preprocess(blankToUndefined, z.string().trim().max(14, "CPF inválido.").transform((v, ctx) => {
    const cpf = normalizeCpf(v);
    if (!cpf) ctx.addIssue({ code: "custom", message: "CPF inválido. Confira os 11 dígitos." });
    return cpf ?? z.NEVER;
  }).optional()),
});
export type CreateClient = z.output<typeof createClientSchema>;

export const searchQuerySchema = z.string().trim().max(40);
export const clientIdSchema = z.uuid();

/** Padrões ILIKE da busca; o ramo de telefone só entra para termo que parece telefone. */
export function searchPatterns(term: string): { name: string; phone?: string } {
  const like = (t: string) => `%${t.replace(/[\\%_]/g, "\\$&")}%`;
  const digits = /^[\d\s()+.-]+$/.test(term) ? term.replace(/\D/g, "") : "";
  return { name: like(term), ...(digits ? { phone: like(digits) } : {}) };
}
